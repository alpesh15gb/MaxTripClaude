import { adminHref } from "@/lib/admin/path";

// What a phone reads to install the panel as an app. It looks only in <head>, and Next.js sends what a page's metadata
// says later, in <body>, whenever the page is ready first. Written here, React puts these in <head> every time.
export default function AdminAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="manifest" href={adminHref("/admin/app.webmanifest")} />
      <link rel="apple-touch-icon" sizes="180x180" href="/brand/app/admin-180.png" />
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content="Max Admin" />
      {children}
    </>
  );
}
