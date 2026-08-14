import "./globals.css";
import Sidebar from "./components/Sidebar";

export const metadata = {
  title: "GA4FIX — real-time tag & consent monitoring",
  description: "Real-user GA4, GTM, and consent monitoring with sub-2-second alerts."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="app">
          <Sidebar />
          <div className="main">{children}</div>
        </div>
      </body>
    </html>
  );
}
