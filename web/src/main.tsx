import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { SmoothScroll } from './components/motion/SmoothScroll';
import { AuthProvider } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeProvider';
import { ToastProvider } from './context/ToastProvider';
import { WishlistProvider } from './context/WishlistProvider';
import { createAppStore } from './store';
import './index.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element #root not found in index.html');
}

// Providers, outermost first: Redux store (the cart) -> router -> toasts -> who is logged in ->
// live socket -> saved pieces -> smooth scrolling -> the pages.
createRoot(root).render(
  <StrictMode>
    <Provider store={createAppStore()}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <RealtimeProvider>
              <WishlistProvider>
                <SmoothScroll>
                  <App />
                </SmoothScroll>
              </WishlistProvider>
            </RealtimeProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </Provider>
  </StrictMode>,
);
