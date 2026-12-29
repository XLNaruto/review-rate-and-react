import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useParams } from "react-router-dom";
import { getSquareLocation, type SquareLocation } from "../../api/square";
import Footer from "../../components/Footer";
import { useKioskHardening } from "../../hooks/useKioskHardening";
import { ChangeTitle } from "../../utils/ChangeTitle";

const RETRY_MS = 30_000;

// The store's review page, on the same site as this screen.
const reviewUrl = (code: string) =>
  new URL(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/s/${encodeURIComponent(code)}`, window.location.origin).href;

// Kiosk screen for a Square store (/kiosk/:locationCode). It only shows the
// store's QR code: customers scan it and leave their review on their own phone.
const LocationQr = () => {
  ChangeTitle("Scan to review");
  useKioskHardening();
  const { locationCode = "" } = useParams();
  // undefined while loading, null for an unknown code.
  const [location, setLocation] = useState<SquareLocation | null>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const found = await getSquareLocation(locationCode);
        if (disposed) return;
        setLocation(found);
        setFailed(false);
      } catch {
        if (disposed) return;
        setFailed(true);
        // Nobody is there to press "Try again" on a kiosk.
        timer = window.setTimeout(load, RETRY_MS);
      }
    };
    void load();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [locationCode]);

  return (
    <div className="min-h-dvh flex flex-col bg-white">
      <main className="flex-1 flex flex-col items-center justify-center px-5 pt-5 text-center">
        {location ? (
          <>
            <p className="text-brand text-[15px] font-bold tracking-wide uppercase">{location.business_name}</p>
            <h1 className="mt-2 text-[32px] leading-[1.15] font-bold">How was it?</h1>
            <p className="mt-2 text-[17px] text-muted-dark">Scan with your phone's camera to leave a review.</p>
            <div className="mt-6 rounded-[30px] border border-border-soft p-3">
              <QRCodeSVG
                value={reviewUrl(location.code)}
                marginSize={4}
                role="img"
                aria-label={`QR code to review ${location.business_name}`}
                className="block w-[min(76vw,50dvh,420px)] h-auto"
              />
            </div>
            <p className="mt-5 text-[15px] text-muted-dark">It opens on your phone. No app or login needed.</p>
          </>
        ) : location === null ? (
          <>
            <h1 className="text-[26px] font-bold">Store not found</h1>
            <p className="mt-2 text-[16px] text-muted-dark">Check the store code in this page's address.</p>
          </>
        ) : failed ? (
          <>
            <h1 className="text-[26px] font-bold">Can't load the QR code</h1>
            <p className="mt-2 text-[16px] text-muted-dark">Check the internet connection. This screen tries again by itself.</p>
          </>
        ) : (
          <p role="status" className="text-[16px] text-muted-dark">
            Loading…
          </p>
        )}
      </main>
      <Footer />
    </div>
  );
};

export default LocationQr;
