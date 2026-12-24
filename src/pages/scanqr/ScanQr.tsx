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
  getEthnicityOptions,
  getGenderOptions,
  getVisitTypeOptions,
  getBudgetOptions,
  getAboutNotice,
  getFeedbackType,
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

// A daily-question survey (the API picks today's question). Its question
// changes every morning, so it's never cached on the phone.
const isDailySurvey = (d: any) =>
  (d?.kind === "survey" || d?.kind === "survey_qr") &&
  d?.survey?.question_day != null;

// A saved "thank you" belongs to this page only if it answered the questions
// shown now. For a daily question this hides yesterday's answer.
const submissionMatches = (d: any, payload: any) => {
  if (!isDailySurvey(d)) return true;
  const ids: string[] = (d?.survey?.questions ?? []).map((q: any) => q?.id);
  const answered = { ...payload?.answers, ...payload?.rrAnswers };
  return ids.length > 0 && ids.every((id) => id && id in answered);
};

// Daily-question surveys are asked fresh on every scan, never stored.
const cacheScan = (slug: string, next: any) => {
  if (isDailySurvey(next)) removeQrData(slug);
  else saveQrData(slug, next);
};

const ScanQr = () => {
  const { slug = "" } = useParams<{ slug: string }>();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [submission, setSubmission] = useState<any>(null);
  // Set when the API answers 403: the slug is valid but the QR isn't taking
  // responses right now. Takes precedence over any cached page below.
  const [closed, setClosed] = useState<QrClosed | null>(null);
  // `qr_code_id` of a survey scan, taken only from this visit's network
  // response (never the cached page or the URL), and sent back on submit so
  // the answer records which printed code it came from.
  const [scanQrCodeId, setScanQrCodeId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // 1) Instant paint from IndexedDB: if we already cached this QR's page
      //    data and the user's submission, render right away — no skeleton.
      //    The leading await also keeps every setState below off the effect's
      //    synchronous path (react-hooks/set-state-in-effect).
      const [cached, saved, cachedClosed] = await Promise.all([
        slug ? getQrData(slug) : Promise.resolve(null),
        slug ? getSubmission(slug) : Promise.resolve(null),
        slug ? getQrClosed(slug) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      if (cachedClosed) {
        // Last answer was a 403: paint the closed screen, not the cached form,
        // so it doesn't flash before the revalidation below confirms it.
        setClosed(cachedClosed);
        setLoading(false);
      } else if (cached && !isDailySurvey(cached)) {
        setData(cached);
        if (saved) {
          setSubmission(saved.payload);
          setSubmitted(true);
        }
        setLoading(false);
      }

      // 2) Revalidate from the network (stale-while-revalidate). On the very
      //    first visit there's no cache, so this is what hides the skeleton.
      //    Skip it entirely while a rate-limit window is open — the gate is
      //    already covering the page and the request would just 429 again.
      const result = slug && !isRateLimited() ? await getScanQr(slug) : null;
      if (cancelled) return;
      if (result?.status === "ok") {
        setClosed(null);
        setData(result.data);
        setScanQrCodeId(result.data?.qr_code_id ?? null);
        cacheScan(slug, result.data);
        if (saved && submissionMatches(result.data, saved.payload)) {
          setSubmission(saved.payload);
          setSubmitted(true);
        } else {
          // e.g. yesterday's answer on a daily-question code: show the form.
          setSubmission(null);
          setSubmitted(false);
        }
      } else if (result?.status === "closed") {
        // Valid slug, but responses are off. Keep the cached page in IndexedDB
        // (it's still the right page once the business reopens) and show the
        // reason the API gave us instead of the form. Remember it so the next
        // refresh opens on this screen rather than flashing the form.
        const next: QrClosed = {
          code: result.code,
          message: result.message,
          ...(result.details ? { details: result.details } : {}),
        };
        setClosed(next);
        saveQrClosed(slug, next);
      } else if (result?.status === "not_found") {
        // The QR is genuinely gone: drop the stale cache so it can't keep
        // painting on later refreshes, and fall through to <InvalidQr/>.
        await removeQrData(slug);
        if (cancelled) return;
        setClosed(null);
        setData(null);
      }
      // "rate_limited" / "error" / skipped: keep whatever we already have
      // (cached page or skeleton) and let the gate/retry handle it.
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  // Re-fetch the scan response, e.g. after the server rejects a respondent-group
  // option the business just removed, or the daily question changed while the
  // page was open, so the form re-renders fresh questions / prompts. The form
  // stays mounted, so answers already picked (e.g. Department) are kept.
  const refreshScan = async () => {
    const result = await getScanQr(slug);
    if (result.status === "ok") {
      setData(result.data);
      setScanQrCodeId(result.data?.qr_code_id ?? null);
      cacheScan(slug, result.data);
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
  const isEmployee = getFeedbackType(data) === "employee";
  const handleSubmitted = () => {
    setSubmitted(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // SURVEY
  if (kind === "survey" || kind === "survey_qr") {
    return (
      <div className="w-full p-4">
        <div className="sm:w-[370px] mx-auto">
          <ExperienceHeader variant={submitted ? "thanks" : "intro"} />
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
            qrCodeId={scanQrCodeId}
            slug={slug}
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
            isEmployee={isEmployee}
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
          <ExperienceHeader variant={submitted ? "thanks" : "intro"} />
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
            initialSubmission={submission}
            userInfoModes={userInfoModes}
            ethnicityOptions={ethnicityOptions}
            reactions={data.reactions ?? []}
            profilePrompts={profilePrompts}
            onRefreshPrompts={refreshScan}
            aboutNotice={aboutNotice}
            reviewQuestion={qr?.review_question}
            isEmployee={isEmployee}
          />
        </div>
      </div>
    );
  }

  // BUSINESS (default)
  return (
    <div className="w-full p-4">
      <div className="sm:w-[370px] mx-auto">
        <ExperienceHeader variant={submitted ? "thanks" : "intro"} />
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
          initialSubmission={submission}
          userInfoModes={userInfoModes}
          ethnicityOptions={ethnicityOptions}
          reactions={data.reactions ?? []}
          profilePrompts={profilePrompts}
          onRefreshPrompts={refreshScan}
          aboutNotice={aboutNotice}
          reviewQuestion={qr?.review_question}
          isEmployee={isEmployee}
        />
      </div>
    </div>
  );
};

export default ScanQr;
