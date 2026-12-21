import type { ReactNode } from "react";

type ContactConsentFieldProps = {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Replaces the default "OK to contact me" text (e.g. the kiosk consent). */
  label?: ReactNode;
  className?: string;
};

// "OK to contact me about this feedback". Shown only once an email is typed;
// starts unticked and is never ticked for the reviewer. The whole row is a
// real <label>, so tapping the text toggles it.
const ContactConsentField = ({
  id,
  checked,
  onChange,
  label = "OK to contact me about this feedback",
  className = "mt-2 flex items-center gap-2 text-[13px] text-placeholder cursor-pointer",
}: ContactConsentFieldProps) => (
  <label htmlFor={id} className={className}>
    <input
      id={id}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 shrink-0 accent-black cursor-pointer"
    />
    {label}
  </label>
);

export default ContactConsentField;
