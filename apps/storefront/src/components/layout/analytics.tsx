import Script from 'next/script';
import type { PublicIntegrations } from '@/lib/api/catalog';

const GA_ID = /^G-[A-Z0-9]{4,20}$/;
const PIXEL_ID = /^\d{6,20}$/;

/**
 * Google Analytics 4 and Meta Pixel, loaded only when the integration is
 * enabled in the admin. Purchases are also sent server-side by the API, so
 * the browser tags record browsing (page views, product views, add to bag).
 */
export function Analytics({ integrations }: { integrations: PublicIntegrations }) {
  const ga = integrations.ga4?.measurementId;
  const pixel = integrations['meta-pixel']?.pixelId;
  return (
    <>
      {ga && GA_ID.test(ga) && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive" />
          <Script id="ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}');`}
          </Script>
        </>
      )}
      {pixel && PIXEL_ID.test(pixel) && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixel}');fbq('track','PageView');`}
        </Script>
      )}
    </>
  );
}

type Gtag = (...args: unknown[]) => void;

/** Sends a browser analytics event to whichever tags are loaded. */
export function trackEvent(name: 'view_item' | 'add_to_cart' | 'begin_checkout' | 'search', params: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  const w = window as unknown as { gtag?: Gtag; fbq?: Gtag };
  w.gtag?.('event', name, params);
  const pixelEvent = { view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout', search: 'Search' }[name];
  w.fbq?.('track', pixelEvent, params);
}
