import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { toAbsoluteUrl } from "../utils/Assets";
import FeedbackSummary from "./FeedbackSummary";
import ReactionPicker from "./ReactionPicker";
import { AnimatedIcon } from "./reactions/AnimatedIcon";
import { reactionBgStyle } from "./reactions/reactionBg";
import SelectDropdown from "./SelectDropdown";
import EthnicityRaceFields from "./EthnicityRaceFields";
import BusinessServiceField from "./BusinessServiceField";
import ProfilePromptField from "./ProfilePromptField";
import VisitBudgetFields from "./VisitBudgetFields";
import { CHOOSE_OPTION_ERROR, visitBudgetMode } from "../utils/visitBudget";
import ContactConsentField from "./ContactConsentField";
import {
  submitReview,
  getScanQrProducts,
  buildProfilePayload,
  buildProfileSummary,
  ethnicityFromPicker,
  PII_FIELD_ERROR_KEYS,
  REVIEW_DESCRIPTION_REQUIRED,
  REVIEW_PII_REQUIRED,
  REVIEW_PROFILE_OPTION_INVALID,
  REVIEW_PROFILE_REQUIRED,
  type AboutOption,
  type BlockedState,
  type EthnicityOption,
  type GenderOption,
  type ProfilePrompt,
  type ScanQrProduct,
  type ScanQrReaction,
  genderLabelOf,
} from "../api";
import { descriptionPlaceholder } from "../utils/descriptionPlaceholder";
import { saveSubmission } from "../utils/SubmissionStore";
import { handleSubmitError } from "../utils/submitErrors";
import { useDemographicsData } from "../hooks/useDemographicsData";
import {
  buildRaceAndEthnicityPayload,
  emptyDemographics,
  validateRequiredDemographics,
  type DemographicsValue,
  type RaceAndEthnicityPayload,
} from "../data/demographics";

// Server limits (spec §4.1).
const TEXT_MAX = 2000;
const EMAIL_MAX = 254;

// Reaction media is a full CDN url from the API; fall back to resolving
// project-relative paths through the asset base just in case.
const resolveReactionSrc = (src: string) =>
  !src
    ? ""
    : /^(https?:)?\/\//i.test(src) || src.startsWith("data:")
      ? src
      : toAbsoluteUrl(src);

const ratings = [1, 2, 3, 4, 5];

type FieldMode = "off" | "optional" | "required";

type UserInfoModes = {
  email_mode?: FieldMode | string;
  age_mode?: FieldMode | string;
  gender_mode?: FieldMode | string;
  postal_code_mode?: FieldMode | string;
  ethnicity_mode?: FieldMode | string;
  race_mode?: FieldMode | string;
  business_service_mode?: FieldMode | string;
  description_mode?: FieldMode | string;
  visit_type_mode?: FieldMode | string;
  budget_mode?: FieldMode | string;
};

type FeedbackSubmission = {
  reaction: string | null;
  // Reaction display info captured at submit time so the restored summary can
  // render even if the vendor's reaction set later changes (mirrors serviceNames).
  reactionLabel?: string;
  reactionMediaUrl?: string;
  reactionBg?: string;
  rating: number | null;
  email: string;
  age: string;
  agePreferNotToSay?: boolean;
  gender: string;
  // The gender answer's label at submit time.
  genderLabel?: string;
  postalCode: string;
  // Ethnicity question answer (value) and its label at submit time.
  ethnicity?: string;
  ethnicityLabel?: string;
  description: string;
  // Visit type / household income answers (values) and labels at submit time.
  visitType?: string;
  visitTypeLabel?: string;
  budgetBand?: string;
  budgetBandLabel?: string;
  contactConsent?: boolean;
  productIds?: string[];
  demographics?: DemographicsValue;
  // Resolved names captured at submit time so the restored summary renders
  // straight from local data — no id→list lookup that could go stale.
  serviceNames?: string[];
  raceAndEthnicity?: RaceAndEthnicityPayload;
  // Respondent-group answers (field_id → option_id) and their resolved labels.
  profile?: Record<string, string>;
  profileAnswers?: { label: string; value: string }[];
};

// Error key for a respondent-group prompt in the shared `errors` map.
const profileKey = (fieldId: string) => `profile:${fieldId}`;

type FeedbackFormProps = {
  onSubmitted?: () => void;
  kind: "business_qr" | "product_qr";
  qrCodeId: string;
  slug: string;
  initialSubmission?: FeedbackSubmission | null;
  userInfoModes?: UserInfoModes;
  /** Answers for the separate Ethnicity question (`about_you.options.ethnicity`). */
  ethnicityOptions?: EthnicityOption[];
  reactions?: ScanQrReaction[];
  /** Vendor-configured reaction/rating prompt; falls back to the default copy. */
  reviewQuestion?: string | null;
  /** Respondent-group questions, in display order. */
  profilePrompts?: ProfilePrompt[];
  /** `about_you.notice`: anonymity text shown above the Department question; null hides it. */
  aboutNotice?: string | null;
  /** Re-fetches the scan response (fresh profile prompts). */
  onRefreshPrompts?: () => Promise<void>;
  /** Business QR: the vendor offers services (`is_product`). */
  isProduct?: boolean;
  /** Gender answers (`about_you.options.gender`). */
  genderOptions: GenderOption[];
  /** Visit type answers (`about_you.options.visit_type`). */
  visitTypeOptions?: AboutOption[];
  /** Household income answers (`about_you.options.budget`). */
  budgetOptions?: AboutOption[];
  /** Switch the page to a state screen after a submit says so. */
  onBlocked?: (state: BlockedState) => void;
  /** `about_you.feedback_type` is "employee": anonymous staff wording. */
  isEmployee?: boolean;
};

const FeedbackForm = ({
  onSubmitted,
  kind,
  qrCodeId,
  slug,
  initialSubmission,
  userInfoModes,
  ethnicityOptions = [],
  reactions = [],
  reviewQuestion,
  profilePrompts = [],
  aboutNotice = null,
  onRefreshPrompts,
  isProduct = false,
  genderOptions,
  visitTypeOptions = [],
  budgetOptions = [],
  onBlocked,
  isEmployee = false,
}: FeedbackFormProps) => {
  // The admin can override the reaction/rating prompt per QR code; an empty or
  // whitespace-only value means "use the default question".
  const question =
    reviewQuestion?.trim() ||
    "How would you rate + react your business experience?";
  // Reactions are configured per-vendor and arrive in display order; sort
  // defensively so the row order is stable regardless of payload ordering.
  const reactionList = [...reactions].sort(
    (a, b) => a.display_order - b.display_order,
  );
  const emailMode = (userInfoModes?.email_mode as FieldMode) ?? "required";
  const ageMode = (userInfoModes?.age_mode as FieldMode) ?? "off";
  // Gender answers come from the API only; with none to offer the question is hidden.
  const genderMode: FieldMode = genderOptions.length
    ? ((userInfoModes?.gender_mode as FieldMode) ?? "off")
    : "off";
  // Postal code and ethnicity/race were always shown before these modes
  // existed, so default to "optional" (visible, not enforced) when absent.
  const postalMode =
    (userInfoModes?.postal_code_mode as FieldMode) ?? "optional";
  const raceMode = (userInfoModes?.race_mode as FieldMode) ?? "optional";
  // The Ethnicity question is new, so it stays hidden when the mode is absent —
  // and when there are no answers to offer.
  const ethnicityMode: FieldMode = ethnicityOptions.length
    ? ((userInfoModes?.ethnicity_mode as FieldMode) ?? "off")
    : "off";
  // ethnicity_mode "off" also hides the ethnicity levels of the Race &
  // Ethnicity picker (absent keeps them, as before the mode existed).
  const pickerEthnicity = userInfoModes?.ethnicity_mode !== "off";
  const descriptionMode =
    (userInfoModes?.description_mode as FieldMode) ?? "off";
  // Visit type / household income: "off", "optional" or "required" — final
  // values from the API. Shown only when the API also sent answers to pick from.
  const visitTypeMode = visitBudgetMode(
    userInfoModes?.visit_type_mode,
    visitTypeOptions,
  );
  const budgetMode = visitBudgetMode(userInfoModes?.budget_mode, budgetOptions);
  const showVisitType = visitTypeMode !== "off";
  const showBudget = budgetMode !== "off";
  // Live ethnicity/race reference data (with static fallback) — used both to
  // render the fields and to resolve ids→names for the save payload.
  // Only fetched when the picker is shown (RV-16).
  const { ethnicities, races } = useDemographicsData(raceMode !== "off");
  // Business services are only offered on a business QR whose vendor has
  // services (`is_product`), and only when the field is on (optional/required).
  const serviceMode: FieldMode =
    kind === "business_qr" && isProduct
      ? ((userInfoModes?.business_service_mode as FieldMode) ?? "off")
      : "off";


  const [selectedReaction, setSelectedReaction] = useState<string | null>(
    initialSubmission?.reaction ?? null,
  );
  const [selectedRating, setSelectedRating] = useState<number | null>(
    initialSubmission?.rating ?? null,
  );
  const [email, setEmail] = useState(initialSubmission?.email ?? "");
  const [age, setAge] = useState(initialSubmission?.age ?? "");
  const [agePreferNotToSay, setAgePreferNotToSay] = useState(
    initialSubmission?.agePreferNotToSay ?? false,
  );
  const [gender, setGender] = useState(initialSubmission?.gender ?? "");
  const [postalCode, setPostalCode] = useState(
    initialSubmission?.postalCode ?? "",
  );
  const [ethnicity, setEthnicity] = useState(
    initialSubmission?.ethnicity ?? "",
  );
  const [description, setDescription] = useState(
    initialSubmission?.description ?? "",
  );
  const [visitType, setVisitType] = useState(
    initialSubmission?.visitType ?? "",
  );
  const [budgetBand, setBudgetBand] = useState(
    initialSubmission?.budgetBand ?? "",
  );
  // Starts unticked; never ticked for the reviewer.
  const [contactConsent, setContactConsent] = useState(
    initialSubmission?.contactConsent ?? false,
  );
  const [demographics, setDemographics] = useState<DemographicsValue>(
    initialSubmission?.demographics ?? emptyDemographics,
  );
  const [profile, setProfile] = useState<Record<string, string>>(
    initialSubmission?.profile ?? {},
  );
  const [products, setProducts] = useState<ScanQrProduct[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(
    initialSubmission?.productIds ?? [],
  );
  const [consent, setConsent] = useState(!!initialSubmission);
  const [submitted, setSubmitted] = useState(!!initialSubmission);
  const [submitting, setSubmitting] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const ageRef = useRef<HTMLInputElement>(null);
  const genderRef = useRef<HTMLButtonElement>(null);
  const postalCodeRef = useRef<HTMLInputElement>(null);
  const serviceRef = useRef<HTMLButtonElement>(null);
  const ethnicityRef = useRef<HTMLDivElement>(null);
  const raceRef = useRef<HTMLDivElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const consentRef = useRef<HTMLInputElement>(null);
  const profileRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const visitTypeRef = useRef<HTMLDivElement>(null);
  const budgetRef = useRef<HTMLDivElement>(null);
  const reactionRowRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const clearError = (key: string) =>
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  const [ratingBursts, setRatingBursts] = useState<Record<number, number>>({});
  const burstIdRef = useRef(0);
  const ratingRowRef = useRef<HTMLDivElement>(null);
  const ratingBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [reactionLeft, setReactionLeft] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartXRef = useRef<number | null>(null);
  const didDragRef = useRef(false);

  // Load the business's services only when the picker is shown (business QR
  // with `is_product`). On failure the list stays empty and the field simply
  // reads "No services found".
  useEffect(() => {
    if (serviceMode === "off" || !slug) return;
    let cancelled = false;
    (async () => {
      const list = await getScanQrProducts(slug);
      if (!cancelled) setProducts(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [serviceMode, slug]);

  const getBtnCenter = (idx: number) => {
    const btn = ratingBtnRefs.current[idx];
    const row = ratingRowRef.current;
    if (!btn || !row) return null;
    const br = btn.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    return br.left - rr.left + br.width / 2;
  };

  const nearestRatingFromX = (x: number) => {
    let best = ratings[0];
    let bestDist = Infinity;
    ratings.forEach((n, i) => {
      const c = getBtnCenter(i);
      if (c == null) return;
      const d = Math.abs(c - x);
      if (d < bestDist) {
        bestDist = d;
        best = n;
      }
    });
    return best;
  };

  useLayoutEffect(() => {
    if (!selectedReaction) return;
    const row = ratingRowRef.current;
    if (!row) return;

    const recompute = () => {
      if (selectedRating == null) {
        setReactionLeft(row.getBoundingClientRect().width - 12);
      } else {
        const c = getBtnCenter(ratings.indexOf(selectedRating));
        if (c != null) setReactionLeft(c);
      }
    };

    recompute();

    const ro = new ResizeObserver(recompute);
    ro.observe(row);
    window.addEventListener("resize", recompute);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", recompute);
    };
  }, [selectedRating, selectedReaction]);

  const handleRatingClick = (n: number) => {
    clearError("rating");
    setSelectedRating(n);
    burstIdRef.current += 1;
    const id = burstIdRef.current;
    setRatingBursts((prev) => ({ ...prev, [n]: id }));
    window.setTimeout(() => {
      setRatingBursts((prev) => {
        if (prev[n] !== id) return prev;
        const next = { ...prev };
        delete next[n];
        return next;
      });
    }, 3000);
  };

  // The Ethnicity answer to send: the question's own answer, else the one the
  // reviewer already gave in the Race & Ethnicity picker (no asking twice).
  const ethnicityOf = (eth: string, demo: DemographicsValue) =>
    ethnicityMode === "off"
      ? ""
      : eth ||
        (raceMode !== "off"
          ? ethnicityFromPicker(demo.ethnicityCategoryId, ethnicityOptions)
          : "");
  const effectiveEthnicity = ethnicityOf(ethnicity, demographics);
  const ethnicityLabel = ethnicityOptions.find(
    (o) => o.value === effectiveEthnicity,
  )?.label;

  const validate = () => {
    const e: Record<string, string> = {};
    if (!selectedReaction) e.reaction = "Please select a reaction.";
    if (!selectedRating) e.rating = "Please select a rating.";

    if (serviceMode === "required" && selectedProductIds.length === 0)
      e.service = "Please select at least one service.";

    validateAbout(e);

    if (descriptionMode === "required" && !description.trim())
      e.description = "Description is required.";

    if (!consent) e.consent = "Please acknowledge and consent to continue.";

    return e;
  };

  const validateAbout = (e: Record<string, string>) => {
    if (emailMode !== "off") {
      const v = email.trim();
      if (!v && emailMode === "required") e.email = "Email is required.";
      else if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
        e.email = "Enter a valid email address.";
    }

    if (ageMode !== "off" && !agePreferNotToSay) {
      const v = age.trim();
      if (!v && ageMode === "required") e.age = "Age is required.";
      else if (v) {
        const n = Number(v);
        if (!/^\d+$/.test(v) || !Number.isInteger(n) || n < 1 || n > 120)
          e.age = "Enter a valid age.";
      }
    }

    // "Choose not to share" (prefer_not_to_say) is an answer like any other.
    if (
      genderMode === "required" &&
      !genderOptions.some((o) => o.value === gender.trim())
    )
      e.gender = "Gender is required.";

    for (const p of profilePrompts) {
      if (p.mode === "required" && !profile[p.field_id])
        e[profileKey(p.field_id)] = `${p.label} is required.`;
    }

    // Postal code: when filled it must be 3–12 characters of letters, digits,
    // dashes or spaces (covers postal-code formats across countries, e.g. UK
    // "SW1A 1AA" / Canada "K1A-0B1"); required only when the mode says so.
    if (postalMode !== "off") {
      const v = postalCode.trim();
      if (!v && postalMode === "required")
        e.postalCode = "Postal code is required.";
      else if (v && !/^[A-Za-z0-9\- ]{3,12}$/.test(v))
        e.postalCode = "Enter a valid postal code (3–12 characters).";
    }

    // "Prefer not to say" is one of the options, so it counts as an answer.
    if (ethnicityMode === "required" && !effectiveEthnicity)
      e.ethnicity = "Ethnicity is required.";

    // race_mode governs the whole ethnicity/race block together: when required,
    // the customer must fill every level that has options — ethnicity (+ its
    // sub-ethnicities), race(s) (+ their sub-races).
    if (raceMode === "required") {
      const raceErr = validateRequiredDemographics(
        demographics,
        ethnicities,
        races,
        pickerEthnicity,
      );
      if (raceErr) e.race = raceErr.message;
    }
    // "Prefer not to say" is one of the options, so it counts as an answer.
    if (
      visitTypeMode === "required" &&
      !visitTypeOptions.some((o) => o.value === visitType)
    )
      e.visitType = CHOOSE_OPTION_ERROR;
    if (
      budgetMode === "required" &&
      !budgetOptions.some((o) => o.value === budgetBand)
    )
      e.budgetBand = CHOOSE_OPTION_ERROR;
  };

  const focusFirstError = (errs: Record<string, string>) => {
    const order: Array<keyof typeof refMap | string> = [
      "reaction",
      "rating",
      "service",
      ...profilePrompts.map((p) => profileKey(p.field_id)),
      "email",
      "age",
      "gender",
      "postalCode",
      "ethnicity",
      "race",
      "visitType",
      "budgetBand",
      "description",
      "consent",
    ];
    const refMap = {
      reaction: reactionRowRef,
      rating: ratingRowRef,
      service: serviceRef,
      email: emailRef,
      age: ageRef,
      gender: genderRef,
      postalCode: postalCodeRef,
      ethnicity: ethnicityRef,
      race: raceRef,
      description: descriptionRef,
      consent: consentRef,
    } as const;
    const first = order.find((k) => errs[k]);
    if (!first) return;
    // A respondent-group prompt's ref is its wrapper — focus the selected pill,
    // else its first pill / the dropdown button.
    const profileEl = first.startsWith("profile:")
      ? profileRefs.current[first.slice("profile:".length)]
      : first === "ethnicity"
        ? ethnicityRef.current
        : first === "visitType"
          ? visitTypeRef.current
          : first === "budgetBand"
            ? budgetRef.current
            : null;
    const el = (
      profileEl
        ? (profileEl.querySelector<HTMLElement>(
            "input:checked, input, button",
          ) ?? profileEl)
        : refMap[first as keyof typeof refMap]?.current
    ) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => {
      if (typeof (el as HTMLInputElement).focus === "function") {
        (el as HTMLInputElement).focus({ preventScroll: true });
      }
    }, 320);
  };

  const setProfileAnswer = (fieldId: string, optionId: string) => {
    clearError(profileKey(fieldId));
    setProfile((prev) => {
      const next = { ...prev };
      if (optionId) next[fieldId] = optionId;
      else delete next[fieldId];
      return next;
    });
  };

  // Server-side safety net for the respondent-group prompts. Returns true when
  // the response was one of the profile errors and has been handled inline.
  const handleProfileError = async (response: any) => {
    const code = response?.data?.error;
    const fieldId: string | undefined = response?.data?.details?.field_id;
    if (
      !fieldId ||
      (code !== REVIEW_PROFILE_REQUIRED &&
        code !== REVIEW_PROFILE_OPTION_INVALID)
    )
      return false;

    const label = profilePrompts.find((p) => p.field_id === fieldId)?.label;
    let message: string =
      response?.data?.message ??
      (label ? `${label} is required.` : "This field is required.");
    if (code === REVIEW_PROFILE_OPTION_INVALID) {
      // The option was removed by the business: reload the prompts, reset this
      // one and ask again.
      setProfileAnswer(fieldId, "");
      await onRefreshPrompts?.();
      message = "That option is no longer available. Please choose again.";
    }
    const errs = { [profileKey(fieldId)]: message };
    setErrors(errs);
    focusFirstError(errs);
    return true;
  };

  // Server-side safety net for the "about you" prompts: show a
  // REVIEW_PII_REQUIRED next to its field. Returns true when handled inline.
  const handlePiiError = (response: any) => {
    const code = response?.data?.error;
    if (code === REVIEW_DESCRIPTION_REQUIRED && descriptionMode !== "off") {
      const errs = { description: "Please add a description." };
      setErrors(errs);
      focusFirstError(errs);
      return true;
    }
    if (code !== REVIEW_PII_REQUIRED) return false;
    const key = PII_FIELD_ERROR_KEYS[response?.data?.details?.field];
    const shown: Record<string, boolean> = {
      email: emailMode !== "off",
      age: ageMode !== "off",
      gender: genderMode !== "off",
      postalCode: postalMode !== "off",
      ethnicity: ethnicityMode !== "off",
      race: raceMode !== "off",
      description: descriptionMode !== "off",
      visitType: showVisitType,
      budgetBand: showBudget,
    };
    if (!key || !shown[key]) return false;
    const errs = {
      [key]:
        key === "visitType" || key === "budgetBand"
          ? CHOOSE_OPTION_ERROR
          : (response?.data?.message ?? "This field is required."),
    };
    setErrors(errs);
    focusFirstError(errs);
    return true;
  };

  const handleSubmit = async () => {
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      focusFirstError(errs);
      return;
    }
    if (submitting) return;

    const about = {
      email,
      age,
      agePreferNotToSay,
      gender,
      postalCode,
      ethnicity,
      demographics,
      profile,
    };
    const sendEthnicity = ethnicityOf(about.ethnicity, about.demographics);
    // Only an answer the question still offers.
    const sendGender =
      genderMode !== "off" &&
      genderOptions.some((o) => o.value === about.gender.trim())
        ? about.gender.trim()
        : "";
    const sendEthnicityLabel = ethnicityOptions.find(
      (o) => o.value === sendEthnicity,
    )?.label;
    const raceAndEthnicity =
      raceMode !== "off"
        ? buildRaceAndEthnicityPayload(
            about.demographics,
            ethnicities,
            races,
            pickerEthnicity,
          )
        : undefined;

    setSubmitting(true);

    const profilePayload = buildProfilePayload(profilePrompts, about.profile);
    const trimmedDescription = description.trim();
    const trimmedEmail = emailMode !== "off" ? about.email.trim() : "";
    // Only answers the question still offers; skipped ones are left out.
    const sendVisitType =
      showVisitType && visitTypeOptions.some((o) => o.value === visitType)
        ? visitType
        : "";
    const sendBudgetBand =
      showBudget && budgetOptions.some((o) => o.value === budgetBand)
        ? budgetBand
        : "";
    const sendContactConsent = !!trimmedEmail && contactConsent;
    const response: any = await submitReview({
      kind,
      qr_code_id: qrCodeId,
      rating: selectedRating as number,
      reaction: selectedReaction as string,
      ...(descriptionMode !== "off" && trimmedDescription
        ? { description: trimmedDescription }
        : {}),
      ...(emailMode !== "off" && about.email.trim()
        ? { email: about.email.trim() }
        : {}),
      ...(sendGender ? { gender: sendGender } : {}),
      ...(ageMode !== "off" && about.agePreferNotToSay
        ? { age_prefer_not_to_say: true }
        : ageMode !== "off" && about.age.trim()
          ? { age: Number(about.age) }
          : {}),
      ...(postalMode !== "off" && about.postalCode.trim()
        ? { postal_code: about.postalCode.trim() }
        : {}),
      ...(sendEthnicity ? { ethnicity: sendEthnicity } : {}),
      ...(serviceMode !== "off" && selectedProductIds.length
        ? { product_ids: selectedProductIds.slice(0, 50) }
        : {}),
      ...(raceAndEthnicity ? { race_and_ethnicity: raceAndEthnicity } : {}),
      ...(profilePayload.length ? { profile: profilePayload } : {}),
      ...(sendVisitType ? { visit_type: sendVisitType } : {}),
      ...(sendBudgetBand ? { budget_band: sendBudgetBand } : {}),
      ...(sendContactConsent ? { contact_consent: true } : {}),
    });

    setSubmitting(false);

    if (!["200", "201"].includes(String(response?.status))) {
      if (await handleProfileError(response)) return;
      if (handlePiiError(response)) return;
      await handleSubmitError(response, {
        onBlocked,
        onRefresh: onRefreshPrompts,
        onReactionUnavailable: () => {
          setSelectedReaction(null);
          setSelectedRating(null);
          setRatingBursts({});
          setErrors({ reaction: "Please pick another reaction." });
        },
      });
      return;
    }

    const chosenReaction = reactionList.find(
      (r) => r.type === selectedReaction,
    );
    await saveSubmission(slug, kind, {
      reaction: selectedReaction,
      reactionLabel: chosenReaction?.label,
      reactionMediaUrl: chosenReaction?.media_url,
      reactionBg: chosenReaction?.background_color,
      rating: selectedRating,
      email: about.email,
      age: about.age,
      agePreferNotToSay: about.agePreferNotToSay,
      gender: sendGender,
      genderLabel: sendGender
        ? genderLabelOf(sendGender, genderOptions)
        : undefined,
      postalCode: about.postalCode,
      ethnicity: sendEthnicity,
      ethnicityLabel: sendEthnicityLabel,
      description,
      visitType: sendVisitType,
      visitTypeLabel: visitTypeOptions.find((o) => o.value === sendVisitType)
        ?.label,
      budgetBand: sendBudgetBand,
      budgetBandLabel: budgetOptions.find((o) => o.value === sendBudgetBand)
        ?.label,
      contactConsent: sendContactConsent,
      productIds: selectedProductIds,
      demographics: about.demographics,
      // Persist resolved names too, so the restored summary needs no lookup.
      serviceNames: products
        .filter((p) => selectedProductIds.includes(p.product_id))
        .map((p) => p.name),
      raceAndEthnicity,
      profile: about.profile,
      profileAnswers: buildProfileSummary(profilePrompts, about.profile),
    });

    setSubmitted(true);
    onSubmitted?.();
  };

  // Visit type / household income for the thank-you summary: labels captured
  // at submit time, else resolved from the live options.
  const visitBudgetSummary = [
    {
      label: "How often do you visit?",
      value:
        initialSubmission?.visitTypeLabel ??
        (showVisitType
          ? visitTypeOptions.find((o) => o.value === visitType)?.label
          : undefined),
    },
    {
      label: "Household income",
      value:
        initialSubmission?.budgetBandLabel ??
        (showBudget
          ? budgetOptions.find((o) => o.value === budgetBand)?.label
          : undefined),
    },
  ].filter((a): a is { label: string; value: string } => !!a.value);

  if (submitted && selectedReaction && selectedRating) {
    return (
      <FeedbackSummary
        reaction={selectedReaction}
        reactionLabel={
          reactionList.find((r) => r.type === selectedReaction)?.label ??
          initialSubmission?.reactionLabel
        }
        reactionMediaUrl={resolveReactionSrc(
          reactionList.find((r) => r.type === selectedReaction)?.media_url ??
            initialSubmission?.reactionMediaUrl ??
            "",
        )}
        reactionBg={
          reactionList.find((r) => r.type === selectedReaction)
            ?.background_color ?? initialSubmission?.reactionBg
        }
        rating={selectedRating}
        email={emailMode !== "off" ? email : ""}
        age={
          ageMode === "off" ? "" : agePreferNotToSay ? "Prefer not to say" : age
        }
        gender={
          genderMode === "off" || !gender
            ? ""
            : (initialSubmission?.genderLabel ??
              genderLabelOf(gender, genderOptions))
        }
        postalCode={postalMode !== "off" ? postalCode : ""}
        services={
          serviceMode !== "off"
            ? (initialSubmission?.serviceNames ??
              products
                .filter((p) => selectedProductIds.includes(p.product_id))
                .map((p) => p.name))
            : []
        }
        description={descriptionMode !== "off" ? description : ""}
        profileAnswers={[
          ...(initialSubmission?.profileAnswers ??
            buildProfileSummary(profilePrompts, profile)),
          ...visitBudgetSummary,
          ...((initialSubmission?.ethnicityLabel ?? ethnicityLabel)
            ? [
                {
                  label: "Ethnicity",
                  value: (initialSubmission?.ethnicityLabel ??
                    ethnicityLabel) as string,
                },
              ]
            : []),
        ]}
        raceAndEthnicity={
          raceMode !== "off"
            ? (initialSubmission?.raceAndEthnicity ??
              buildRaceAndEthnicityPayload(
                demographics,
                ethnicities,
                races,
                pickerEthnicity,
              ))
            : undefined
        }
      />
    );
  }

  // The anonymity notice sits right above the Department question (or the
  // first group question when there's no Department).
  const noticeFieldId =
    profilePrompts.find((p) => /department/i.test(p.label))?.field_id ??
    profilePrompts[0]?.field_id;

  return (
    <div className="animate-fade-in-up [animation-delay:320ms]">
      {!selectedReaction && (
        <div className="animate-fade-in mb-5">
          <h2 className="text-[15px] font-medium required mb-3">
            {question}
          </h2>
          <div
            ref={reactionRowRef}
            className={`border rounded-[10rem] p-5 ${
              errors.reaction ? "border-red-500" : "border-border-mute"
            }`}
          >
            <ReactionPicker
              reactions={reactionList}
              onSelect={(type) => {
                clearError("reaction");
                setSelectedReaction(type);
              }}
            />
          </div>
          {errors.reaction && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.reaction}</p>
          )}
        </div>
      )}

      {selectedReaction && (
        <div className="animate-fade-in mb-5">
          <h2 className="text-[15px] font-medium required mb-3">
            {question}
          </h2>
          <div
            ref={ratingRowRef}
            className={`relative border rounded-[10rem] p-5 flex justify-around items-center ${
              errors.rating ? "border-red-500" : "border-border-mute"
            }`}
          >
            {(() => {
              const r = reactionList.find((x) => x.type === selectedReaction);
              if (!r) return null;
              const handlePointerDown = (
                e: React.PointerEvent<HTMLButtonElement>,
              ) => {
                e.preventDefault();
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                setIsDragging(true);
                dragStartXRef.current = e.clientX;
                didDragRef.current = false;
              };
              const handlePointerMove = (
                e: React.PointerEvent<HTMLButtonElement>,
              ) => {
                if (!isDragging) return;
                const row = ratingRowRef.current;
                if (!row) return;
                if (
                  dragStartXRef.current != null &&
                  Math.abs(e.clientX - dragStartXRef.current) > 4
                ) {
                  didDragRef.current = true;
                }
                const rawX = e.clientX - row.getBoundingClientRect().left;
                const firstC = getBtnCenter(0);
                const lastC = getBtnCenter(ratings.length - 1);
                const minX = firstC ?? 0;
                const maxX = lastC ?? row.getBoundingClientRect().width;
                const x = Math.max(minX, Math.min(maxX, rawX));
                setReactionLeft(x);
                const n = nearestRatingFromX(x);
                if (n !== selectedRating) handleRatingClick(n);
              };
              const handlePointerUp = (
                e: React.PointerEvent<HTMLButtonElement>,
              ) => {
                if (!isDragging) return;
                setIsDragging(false);
                dragStartXRef.current = null;
                try {
                  (e.currentTarget as HTMLElement).releasePointerCapture(
                    e.pointerId,
                  );
                } catch {
                  /* noop */
                }
                if (selectedRating != null) {
                  const c = getBtnCenter(ratings.indexOf(selectedRating));
                  if (c != null) setReactionLeft(c);
                }
              };
              const style: React.CSSProperties = {
                left: reactionLeft ?? undefined,
                top: 0,
                transform: "translate(-50%, -50%)",
                transition: isDragging
                  ? "none"
                  : "left 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                touchAction: "none",
                ...reactionBgStyle(r.background_color),
              };
              return (
                <button
                  type="button"
                  aria-label="Drag to set rating, or tap to change reaction"
                  onClick={() => {
                    if (didDragRef.current) {
                      didDragRef.current = false;
                      return;
                    }
                    setSelectedReaction(null);
                    setSelectedRating(null);
                    setRatingBursts({});
                  }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  style={style}
                  className={`reaction-bg absolute w-8 h-8 rounded-full flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing border-2 border-white shadow-md ${
                    isDragging ? "scale-110" : ""
                  } transition-transform duration-150 ease-out`}
                >
                  <AnimatedIcon
                    className="w-[22px] h-[22px] object-contain pointer-events-none"
                    src={resolveReactionSrc(r.media_url)}
                    alt={r.label}
                    decoding="async"
                  />
                </button>
              );
            })()}
            {ratings.map((n, i) => {
              const active = selectedRating === n;
              const burst = ratingBursts[n];
              return (
                <button
                  key={n}
                  ref={(el) => {
                    ratingBtnRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => handleRatingClick(n)}
                  className={`relative w-[40px] h-[40px] rounded-full flex items-center justify-center text-[19px] font-semibold cursor-pointer transition-colors p-[5px] ${
                    active
                      ? "bg-brand text-white"
                      : "bg-surface-soft text-black hover:bg-brand hover:text-white"
                  }`}
                >
                  {n}
                  {burst && (
                    <span
                      key={burst}
                      className="pointer-events-none absolute left-1/2 -top-2 text-brand text-[20px] font-bold animate-float-up"
                    >
                      +{n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {errors.rating && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.rating}</p>
          )}
        </div>
      )}

      {serviceMode !== "off" && (
        <div className="mb-5">
          <label
            className={`field-label ${serviceMode === "required" ? "required" : ""}`}
          >
            Business Service
          </label>
          <div className="mt-2">
            <BusinessServiceField
              ref={serviceRef}
              products={products}
              value={selectedProductIds}
              onChange={(v) => {
                clearError("service");
                setSelectedProductIds(v);
              }}
              required={serviceMode === "required"}
              error={!!errors.service}
            />
          </div>
          {errors.service && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.service}</p>
          )}
        </div>
      )}

      {profilePrompts.map((p) => (
        <Fragment key={p.field_id}>
          {aboutNotice && p.field_id === noticeFieldId && (
            <p className="mb-4 text-[13px] leading-snug text-placeholder whitespace-pre-line">
              {aboutNotice}
            </p>
          )}
          <ProfilePromptField
            ref={(el) => {
              profileRefs.current[p.field_id] = el;
            }}
            idPrefix="feedback"
            prompt={p}
            alwaysDropdown
            value={profile[p.field_id] ?? ""}
            onChange={(v) => setProfileAnswer(p.field_id, v)}
            error={errors[profileKey(p.field_id)]}
          />
        </Fragment>
      ))}

      {genderMode !== "off" && (
        <div className="mb-5">
          <label
            className={`field-label ${genderMode === "required" ? "required" : ""}`}
          >
            Enter Your Gender
          </label>
          <SelectDropdown
            ref={genderRef}
            id="gender"
            value={gender}
            onChange={(v) => {
              clearError("gender");
              setGender(v);
            }}
            options={genderOptions}
            placeholder="Select your gender"
            error={!!errors.gender}
          />
          {errors.gender && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.gender}</p>
          )}
        </div>
      )}

      {postalMode !== "off" && (
        <div className="mb-5">
          <label
            className={`field-label ${postalMode === "required" ? "required" : ""}`}
            htmlFor="postal-code"
          >
            Postal Code
          </label>
          <input
            ref={postalCodeRef}
            id="postal-code"
            type="text"
            maxLength={12}
            placeholder="e.g. 380015 or SW1A 1AA"
            value={postalCode}
            onChange={(e) => {
              clearError("postalCode");
              setPostalCode(
                e.target.value.replace(/[^A-Za-z0-9\- ]/g, "").slice(0, 12),
              );
            }}
            className={`field-input ${errors.postalCode ? "border-red-500" : ""}`}
          />
          {errors.postalCode && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.postalCode}</p>
          )}
        </div>
      )}

      {ethnicityMode !== "off" && (
        <ProfilePromptField
          ref={ethnicityRef}
          idPrefix="feedback"
          prompt={{
            field_id: "ethnicity",
            label: "Ethnicity",
            mode: ethnicityMode,
            options: ethnicityOptions.map((o) => ({
              id: o.value,
              label: o.label,
            })),
          }}
          value={effectiveEthnicity}
          onChange={(v) => {
            clearError("ethnicity");
            setEthnicity(v);
          }}
          error={errors.ethnicity}
        />
      )}

      {raceMode !== "off" && (
        <div ref={raceRef}>
          <EthnicityRaceFields
            idPrefix="feedback"
            showEthnicity={pickerEthnicity}
            required={raceMode === "required"}
            error={errors.race}
            value={demographics}
            onChange={(v) => {
              clearError("race");
              // A picker ethnicity fills the Ethnicity question too.
              if (ethnicityFromPicker(v.ethnicityCategoryId, ethnicityOptions))
                clearError("ethnicity");
              setDemographics(v);
            }}
          />
        </div>
      )}

      {emailMode !== "off" && (
        <div className="mb-5">
          <label
            className={`field-label ${emailMode === "required" ? "required" : ""}`}
            htmlFor="email"
          >
            Enter Your Email
          </label>
          <input
            ref={emailRef}
            id="email"
            type="email"
            maxLength={EMAIL_MAX}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              clearError("email");
              setEmail(e.target.value);
              // Clearing the email also clears the contact tick.
              if (!e.target.value.trim()) setContactConsent(false);
            }}
            className={`field-input ${errors.email ? "border-red-500" : ""}`}
          />
          {errors.email && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.email}</p>
          )}
          {email.trim() && (
            <ContactConsentField
              id="contact-consent"
              checked={contactConsent}
              onChange={setContactConsent}
            />
          )}
        </div>
      )}

      {ageMode !== "off" && (
        <div className="mb-5">
          <label
            className={`field-label ${ageMode === "required" ? "required" : ""}`}
            htmlFor="age"
          >
            Enter Your Age
          </label>
          <input
            ref={ageRef}
            id="age"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            placeholder="e.g. 28"
            value={age}
            disabled={agePreferNotToSay}
            onChange={(e) => {
              clearError("age");
              setAge(e.target.value.replace(/\D/g, "").slice(0, 3));
            }}
            className={`field-input disabled:opacity-60 ${errors.age ? "border-red-500" : ""}`}
          />
          <label className="mt-2 flex items-center gap-2 text-[13px] text-placeholder cursor-pointer">
            <input
              type="checkbox"
              checked={agePreferNotToSay}
              onChange={(e) => {
                clearError("age");
                setAgePreferNotToSay(e.target.checked);
                if (e.target.checked) setAge("");
              }}
              className="h-4 w-4 accent-black cursor-pointer"
            />
            Prefer not to say
          </label>
          {errors.age && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.age}</p>
          )}
        </div>
      )}

      <VisitBudgetFields
        idPrefix="feedback"
        visitTypeMode={visitTypeMode}
        budgetMode={budgetMode}
        visitTypeOptions={visitTypeOptions}
        budgetOptions={budgetOptions}
        visitType={visitType}
        budgetBand={budgetBand}
        onVisitTypeChange={(v) => {
          clearError("visitType");
          setVisitType(v);
        }}
        onBudgetBandChange={(v) => {
          clearError("budgetBand");
          setBudgetBand(v);
        }}
        visitTypeError={errors.visitType}
        budgetError={errors.budgetBand}
        visitTypeRef={visitTypeRef}
        budgetRef={budgetRef}
      />

      {descriptionMode !== "off" && (
        <div className="mb-5">
          <label
            className={`field-label ${descriptionMode === "required" ? "required" : ""}`}
            htmlFor="description"
          >
            Description
          </label>
          <textarea
            ref={descriptionRef}
            id="description"
            placeholder={descriptionPlaceholder(isEmployee)}
            maxLength={TEXT_MAX}
            value={description}
            onChange={(e) => {
              clearError("description");
              setDescription(e.target.value.slice(0, TEXT_MAX));
            }}
            className={`field-textarea ${errors.description ? "border-red-500" : ""}`}
          />
          <p className="mt-1 text-right text-[11px] text-placeholder">
            {description.length}/{TEXT_MAX}
          </p>
          {errors.description && (
            <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.description}</p>
          )}
        </div>
      )}
      <div className="mb-5">
        {/* One <label> wraps the box and the text, so a click anywhere on
            the row toggles it exactly once. */}
        <label
          htmlFor="consent"
          className="flex items-start gap-3 cursor-pointer rounded-2xl p-1"
        >
          <input
            ref={consentRef}
            id="consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => {
              clearError("consent");
              setConsent(e.target.checked);
            }}
            className={`mt-0.5 h-5 w-5 shrink-0 accent-black cursor-pointer rounded ${
              errors.consent ? "border border-red-500" : ""
            }`}
          />
          <span className="text-[13px] leading-snug text-placeholder">
            I acknowledge the sharing of my personal information and consent to
            its collection, use, and processing for the intended purposes.
            <span className="text-red-500 ml-0.5">*</span>
          </span>
        </label>
        {errors.consent && (
          <p role="alert" className="mt-1.5 text-xs text-red-500">{errors.consent}</p>
        )}
      </div>
      <button
        type="button"
        onClick={handleSubmit}
        disabled={submitting}
        className="w-full rounded-full bg-black py-5 text-sm font-medium text-white hover:opacity-90 active:scale-[0.98] transition-all duration-300 disabled:opacity-60 disabled:cursor-not-allowed disabled:active:scale-100"
      >
        {submitting ? "Submitting…" : "Submit feedback"}
      </button>
    </div>
  );
};

export default FeedbackForm;
