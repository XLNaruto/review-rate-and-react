import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";

// One step of the Square flow. The title takes focus when the step opens, so
// screen readers announce it.
export const SquareScreen = ({
  business,
  eyebrow,
  title,
  description,
  onBack,
  children,
}: {
  business: string;
  /** Sits between the business name and the title. */
  eyebrow?: ReactNode;
  title: string;
  description?: ReactNode;
  onBack?: () => void;
  children?: ReactNode;
}) => {
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="flex-1 flex flex-col pb-4 animate-fade-in-up">
      <div className="flex items-center gap-1 min-h-11 mb-2">
        {onBack && (
          <button
            type="button"
            aria-label="Back"
            onClick={onBack}
            className="-ml-3 w-11 h-11 shrink-0 grid place-items-center rounded-full cursor-pointer transition-colors hover:bg-surface-soft"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-5 h-5">
              <path d="M15 5l-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <p className="text-brand text-[13px] font-bold tracking-wide uppercase">{business}</p>
      </div>
      {eyebrow}
      <h1 ref={titleRef} tabIndex={-1} className="text-[26px] leading-[1.2] font-bold outline-none">
        {title}
      </h1>
      {description && (
        <div className="mt-2 text-[15px] leading-[1.45] text-muted-dark">{description}</div>
      )}
      {children}
    </section>
  );
};

export const SquareButton = ({
  variant = "primary",
  className = "",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" }) => (
  <button
    type={type}
    {...rest}
    className={`w-full min-h-[52px] rounded-full px-5 text-[16px] font-semibold cursor-pointer transition active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 ${
      variant === "primary"
        ? "bg-brand text-white hover:brightness-90"
        : "bg-white text-black border border-border-soft hover:border-black"
    } ${className}`}
  />
);

// What the current review is about, above the question.
export const ReviewTarget = ({ name }: { name: string }) => (
  <p className="mb-1 text-[15px] text-muted-dark">
    Reviewing: <b className="text-black">{name}</b>
  </p>
);
