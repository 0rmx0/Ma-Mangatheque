import NavBar from "@/components/NavBar";
import AppFooter from "@/components/AppFooter";
import BackToTop from "@/components/BackToTop";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <NavBar />
      <BackToTop />
      <AppFooter />
    </>
  );
}
