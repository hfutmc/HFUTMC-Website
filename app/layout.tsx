import type { Metadata } from "next";
import "./globals.css";
import "./ui-overrides.css";
import "./mobile-experience.css";
import "./hearth-theme.css";
import { AuthProvider } from "@/lib";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";
import { GuestGuard } from "@/components/guest-guard";
import { GlobalModal } from "@/lib/mc-modal-global";
import { UploadManager } from "@/lib/upload-manager";
import { GlobalDecor } from "@/components/global-decor";
import { LanguageProvider } from "@/components/language-provider";
import { MobileShortcuts } from "@/components/mobile-shortcuts";

export const metadata: Metadata = {
  icons: { icon: { url: "/imgs/ui/hfutmc-site-icon.png", type: "image/png", sizes: "64x64" } },
  title: "HFUT Minecraft",
  description: "合肥工业大学 Minecraft 社区官网",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased" suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        <a className="mc-skip-link" href="#main-content">跳到主要内容</a>
        <LanguageProvider>
          <AuthProvider>
            <GuestGuard>
              <UploadManager>
                <Header />
                <main id="main-content" tabIndex={-1} className="mc-page-enter flex-1">{children}</main>
                <Footer />
                <MobileShortcuts />
                <GlobalModal />
                <GlobalDecor />
              </UploadManager>
            </GuestGuard>
          </AuthProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
