import { Outlet } from 'react-router';
import { CustomCursor } from '../components/motion/CustomCursor';
import { SiteFooter } from '../components/layout/SiteFooter';
import { SiteNav } from '../components/layout/SiteNav';
import { CartDrawer } from '../components/shop/CartDrawer';
import { PageTransition } from '../components/ui/PageTransition';
import { useAuth } from '../hooks/useAuth';

/** Frame for public pages: floating nav, page content, footer, custom cursor and paper grain. */
export function SiteLayout() {
  const { user } = useAuth();
  return (
    <div className="grain relative min-h-screen">
      <CustomCursor />
      <SiteNav />
      <PageTransition>
        <Outlet />
      </PageTransition>
      <SiteFooter />
      {user?.role === 'customer' && <CartDrawer />}
    </div>
  );
}
