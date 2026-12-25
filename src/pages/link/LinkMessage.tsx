import type { ReactNode } from "react";
import ExperienceHeader from "../../components/ExperienceHeader";
import type { KioskLinkBusiness, LinkFailure } from "../../api/kioskLink";
import { BusinessBlock, KioskButton, KioskScreen } from "../kiosk/KioskUi";

// Phone-width column that fills the space above the site footer (56px).
export const LinkPage = ({ children }: { children: ReactNode }) => (
  <div className="w-full max-w-[420px] min-h-[calc(100dvh-56px)] mx-auto px-4 pt-4 flex flex-col">{children}</div>
);

const TEXT: Record<LinkFailure, { title: string; description: string; retry: boolean }> = {
  invalid: {
    title: "This link isn't valid anymore",
    description: "Check that you opened the whole link, or ask the business for a new one.",
    retry: false,
  },
  not_published: { title: "Not set up yet", description: "Please check back soon.", retry: true },
  closed: { title: "This kiosk is closed right now", description: "Please check back later.", retry: true },
  not_accepting: {
    title: "Not accepting feedback right now",
    description: "Please check back later.",
    retry: true,
  },
  rate_limited: { title: "Too many tries", description: "Wait a minute, then try again.", retry: true },
  offline: { title: "No connection", description: "Check your internet connection, then try again.", retry: true },
  error: { title: "Something went wrong", description: "Please try again in a moment.", retry: true },
};

type Props = {
  reason: LinkFailure;
  business?: KioskLinkBusiness | null;
  kioskName?: string | null;
  busy: boolean;
  onRetry: () => void;
};

// A link that can't open anything right now.
const LinkMessage = ({ reason, business, kioskName, busy, onRetry }: Props) => {
  const text = TEXT[reason];
  return (
    <LinkPage>
      <KioskScreen>
        <ExperienceHeader
          title={text.title}
          description={[kioskName, text.description].filter(Boolean).join(" · ")}
        />
        {business && <BusinessBlock logo={business.logo_url} name={business.name} />}
        {text.retry && (
          <KioskButton className="mt-auto" disabled={busy} onClick={onRetry}>
            {busy ? "Checking…" : "Try again"}
          </KioskButton>
        )}
      </KioskScreen>
    </LinkPage>
  );
};

export default LinkMessage;
