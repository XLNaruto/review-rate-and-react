import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import ExperienceHeader from "../../components/ExperienceHeader";
import BusinessDetails from "../../components/BusinessDetails";
import FeedbackForm from "../../components/FeedbackForm";
import SurveyForm from "../../components/SurveyForm";
import SmartImage from "../../components/SmartImage";
import SkeletonReaction from "../../components/SkeletonReaction";
import InvalidQr from "../../components/InvalidQr";
import ScanClosed from "../../components/ScanClosed";
import { toAbsoluteUrl } from "../../utils/Assets";
import {
  getAboutNotice,
  getEthnicityOptions,
  getGenderOptions,
  getVisitTypeOptions,
  getBudgetOptions,
  getProfilePrompts,
  getScanQr,
  getUserInfoModes,
  type BlockedState,
} from "../../api";
import {
  getSubmission,
  getQrData,
  getQrClosed,
  saveQrData,
  saveQrClosed,
  removeQrData,
  type QrClosed,
  type SubmissionRecord,
} from "../../utils/SubmissionStore";
import { isRateLimited } from "../../utils/RateLimit";

const BLANK_IMAGE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><defs><linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'><stop offset='0%25' stop-color='%23f5f5f5'/><stop offset='100%25' stop-color='%23e5e5e5'/></linearGradient></defs><rect width='200' height='200' fill='url(%23bg)'/><g opacity='0.5'><circle cx='30' cy='30' r='3' fill='%23999999'/><circle cx='170' cy='40' r='2' fill='%23bbbbbb'/><circle cx='40' cy='170' r='2.5' fill='%23aaaaaa'/><circle cx='175' cy='165' r='3' fill='%23999999'/></g><g transform='translate(100 100)'><rect x='-46' y='-46' width='92' height='92' rx='16' fill='%23ffffff' opacity='0.9'/><rect x='-46' y='-46' width='92' height='92' rx='16' fill='none' stroke='%23111111' stroke-width='2.5'/><circle cx='-18' cy='-18' r='8' fill='%23111111'/><path d='M-46 18 L-20 -4 L0 12 L20 -8 L46 16 L46 38 L-46 38 Z' fill='%23111111' opacity='0.85'/></g></svg>";

const resolveSrc = (src: string) =>
  !src
    ? BLANK_IMAGE
    : /^(https?:)?\/\//i.test(src) || src.startsWith("data:")
      ? src
      : toAbsoluteUrl(src);

// The form a scan-qr payload renders, as saved with its submission.
const formKind = (data: any) =>
  data?.kind === "survey" || data?.kind === "survey_qr"
    ? "survey"
    : data?.kind === "product_qr" || data?.qr?.type === "product"
      ? "product_qr"
      : "business_qr";

// A saved submission belongs to this page when it was made on the same kind of
// form and, for a survey, answered every question shown now (a daily-question
// survey asks a new one each day).
const submissionMatches = (data: any, saved: SubmissionRecord) => {
  if (saved.kind !== formKind(data)) return false;
  if (saved.kind !== "survey") return true;
  const answered = {
    ...saved.payload?.answers,
    ...saved.payload?.rrAnswers,
  };
  const questions: any[] = data?.survey?.questions ?? [];
  return questions.every((q) => q?.id && q.id in answered);
};

// `slug` and `sendToken` are set when a personal link (/l/:token) opens this
// page; a scan reads the slug from the URL.
type Props = { slug?: string; sendToken?: string };

const ScanQr = ({ slug: linkSlug, sendToken }: Props) => {
  const { slug: urlSlug = "" } = useParams<{ slug: string }>();
  const slug = linkSlug ?? urlSlug;
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [submission, setSubmission] = useState<any>(null);
  // Set when the API answers 403: the slug is valid but the QR isn't taking
  // responses right now. Takes precedence over any cached page below.
  const [closed, setClosed] = useState<QrClosed | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // The same printed code can be a survey one day and a business QR the
      // next, so the page is always rendered from a fresh scan: the IndexedDB
      // copy is only a fallback for when the network can't answer. The leading
      // await also keeps every setState below off the effect's synchronous
      // path (react-hooks/set-state-in-effect).
      const [cached, saved, cachedClosed] = await Promise.all([
        slug ? getQrData(slug) : Promise.resolve(null),
        // Saved per slug, but each personal link is its own request (a weekly
        // send, or someone else on this device), so it starts with the form.
        slug && !sendToken ? getSubmission(slug) : Promise.resolve(null),
        slug ? getQrClosed(slug) : Promise.resolve(null),
      ]);
      if (cancelled) return;

      // Restore the "thank you" summary only for a submission made on the page
      // that's shown now (same kind and, for a survey, the same questions).
      const showPage = (page: any) => {
        setData(page);
        if (saved && submissionMatches(page, saved)) {
          setSubmission(saved.payload);
          setSubmitted(true);
        } else {
          setSubmission(null);
          setSubmitted(false);
        }
      };

      // Skip the request entirely while a rate-limit window is open — the gate
      // is already covering the page and the request would just 429 again.
      const result = slug && !isRateLimited() ? await getScanQr(slug) : null;
      if (cancelled) return;
      if (result?.status === "ok") {
        setClosed(null);
        showPage(result.data);
        saveQrData(slug, result.data);
      } else if (result?.status === "closed") {
        // Valid slug, but responses are off. Keep the cached page in IndexedDB
        // (it's still the right page once the business reopens) and show the
        // reason the API gave us instead of the form.
        const next: QrClosed = {
          code: result.code,
          message: result.message,
          ...(result.details ? { details: result.details } : {}),
        };
        setClosed(next);
        saveQrClosed(slug, next);
      } else if (result?.status === "not_found") {
        // The QR is genuinely gone: drop the stale cache and fall through to
        // <InvalidQr/>.
        await removeQrData(slug);
        if (cancelled) return;
        setClosed(null);
        setData(null);
      } else if (cachedClosed) {
        // "rate_limited" / "error" / skipped: fall back to the last answer we
        // had (the gate/retry handles the rest).
        setClosed(cachedClosed);
      } else if (cached) {
        showPage(cached);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, sendToken]);

  // Re-fetch the scan response, e.g. after the server rejects a respondent-group
  // option the business just removed, or the day's survey question changed, so
  // the form re-renders with fresh data.
  const refreshScan = async () => {
    const result = await getScanQr(slug);
    if (result.status === "ok") {
      setData(result.data);
      saveQrData(slug, result.data);
    } else if (result.status === "closed") {
      handleBlocked({
        kind: "closed",
        code: result.code,
        message: result.message,
        ...(result.details ? { details: result.details } : {}),
      });
    } else if (result.status === "not_found") {
      handleBlocked({ kind: "not_found" });
    }
  };

  // A submit found the QR gone / the survey window shut / the vendor not
  // accepting: switch to the matching state screen.
  const handleBlocked = (state: BlockedState) => {
    window.scrollTo({ top: 0 });
    if (state.kind === "not_found") {
      removeQrData(slug);
      setClosed(null);
      setData(null);
      return;
    }
    const next: QrClosed = {
      code: state.code,
      message: state.message,
      ...(state.details ? { details: state.details } : {}),
    };
    setClosed(next);
    saveQrClosed(slug, next);
  };

  if (loading) return <SkeletonReaction />;
  if (closed)
    return (
      <ScanClosed
        code={closed.code}
        message={closed.message}
        details={closed.details}
      />
    );
  if (!data) return <InvalidQr />;

  const { kind, qr, vendor, product, survey } = data;
  const logo = resolveSrc(vendor?.logo_url);
  const qrCodeId = data.qr_code_id ?? qr?.qr_code_id ?? qr?.id ?? "";
  const surveyId = data.survey_id ?? survey?.id ?? "";
  const profilePrompts = getProfilePrompts(data);
  const userInfoModes = getUserInfoModes(data);
  const ethnicityOptions = getEthnicityOptions(data);
  const genderOptions = getGenderOptions(data);
  const visitTypeOptions = getVisitTypeOptions(data);
  const budgetOptions = getBudgetOptions(data);
  const aboutNotice = getAboutNotice(data);
  // The default intro says "You scanned a QR", which a personal link didn't.
  const introLine =
    sendToken && !submitted
      ? "Choose how you want to leave feedback"
      : undefined;
  const handleSubmitted = () => {
    setSubmitted(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // SURVEY
  if (kind === "survey" || kind === "survey_qr") {
    return (
      <div className="w-full p-4">
        <div className="sm:w-[370px] mx-auto">
          <ExperienceHeader
            variant={submitted ? "thanks" : "intro"}
            description={introLine}
          />
          <div className="mb-5 animate-fade-in-up [animation-delay:80ms]">
            <h5 className="text-center text-placeholder text-[14px] mb-2">
              Business
            </h5>
            <SmartImage
              wrapperClassName="block mx-auto w-[90px] h-[90px] rounded-full"
              className="w-full h-full object-cover rounded-full"
              src={logo}
              alt={vendor?.business_name}
            />
            <h2 className="text-[20px] font-bold text-center mt-2">
              {vendor?.business_name}
            </h2>
          </div>

          <div className="survey-card mb-5 animate-fade-in-up [animation-delay:160ms]">
            <h2 className="font-bold text-[18px] mb-4">Survey</h2>
            <div className="flex items-center gap-3">
              <SmartImage
                wrapperClassName="block w-[24px] h-[24px] shrink-0"
                className="w-full h-full"
                src={toAbsoluteUrl("media/icons/filter-mail-edit.svg")}
                alt="survey"
              />
              {/* Never the internal `survey.name` (RV-02). */}
              <p className="text-[14px]">
                {survey?.title?.trim() || "Help us personalize your experience"}
              </p>
            </div>
          </div>

          <SurveyForm
            onSubmitted={handleSubmitted}
            surveyId={surveyId}
            // Only the printed QR's id (top-level `qr_code_id`); absent/null
            // on the survey's own link, so nothing is sent.
            qrCodeId={data.qr_code_id ?? null}
            slug={slug}
            sendToken={sendToken}
            initialSubmission={submission}
            questions={survey?.questions ?? []}
            reactionOnAllQuestions={!!survey?.reaction_on_all_questions}
            isCadence={survey?.question_day != null}
            genderOptions={genderOptions}
            visitTypeOptions={visitTypeOptions}
            budgetOptions={budgetOptions}
            onBlocked={handleBlocked}
            userInfoModes={userInfoModes}
            ethnicityOptions={ethnicityOptions}
            reactions={data.reactions ?? []}
            profilePrompts={profilePrompts}
            onRefreshPrompts={refreshScan}
            aboutNotice={aboutNotice}
          />
        </div>
      </div>
    );
  }

  // PRODUCT
  if (kind === "product_qr" || qr?.type === "product") {
    return (
      <div className="w-full p-4">
        <div className="sm:w-[370px] mx-auto">
          <ExperienceHeader
            variant={submitted ? "thanks" : "intro"}
            description={introLine}
          />
          <BusinessDetails
            key={submitted ? "thanks" : "intro"}
            variant="product"
            logo={logo}
            name={vendor?.business_name}
            productImage={resolveSrc(product?.image)}
            productName={product?.name ?? qr.name}
            productCategory={product?.category}
          />
          <FeedbackForm
            onSubmitted={handleSubmitted}
            kind="product_qr"
            genderOptions={genderOptions}
            visitTypeOptions={visitTypeOptions}
            budgetOptions={budgetOptions}
            onBlocked={handleBlocked}
            qrCodeId={qrCodeId}
            slug={slug}
            sendToken={sendToken}
            initialSubmission={submission}
            userInfoModes={userInfoModes}
            ethnicityOptions={ethnicityOptions}
            reactions={data.reactions ?? []}
            profilePrompts={profilePrompts}
            onRefreshPrompts={refreshScan}
            reviewQuestion={qr?.review_question}
            aboutNotice={aboutNotice}
          />
        </div>
      </div>
    );
  }

  // BUSINESS (default)
  return (
    <div className="w-full p-4">
      <div className="sm:w-[370px] mx-auto">
        <ExperienceHeader
            variant={submitted ? "thanks" : "intro"}
            description={introLine}
          />
        <BusinessDetails
          key={submitted ? "thanks" : "intro"}
          variant="business"
          logo={logo}
          name={vendor?.business_name}
          location={data.location_name ?? ""}
          about={vendor?.about_business ?? ""}
          website={vendor?.business_url ?? vendor?.business_link ?? ""}
          socialLinks={vendor?.social_links ?? {}}
        />
        <FeedbackForm
          onSubmitted={handleSubmitted}
          kind="business_qr"
          // Older cached payloads predate `is_product`: fall back to the mode.
          isProduct={data.is_product ?? true}
          genderOptions={genderOptions}
          visitTypeOptions={visitTypeOptions}
          budgetOptions={budgetOptions}
          onBlocked={handleBlocked}
          qrCodeId={qrCodeId}
          slug={slug}
          sendToken={sendToken}
          initialSubmission={submission}
          userInfoModes={userInfoModes}
          ethnicityOptions={ethnicityOptions}
          reactions={data.reactions ?? []}
          profilePrompts={profilePrompts}
          onRefreshPrompts={refreshScan}
          reviewQuestion={qr?.review_question}
          aboutNotice={aboutNotice}
        />
      </div>
    </div>
  );
};

export default ScanQr;
