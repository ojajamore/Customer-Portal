import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import '@refinedev/antd/dist/reset.css';
import App from './App';
import './styles.css';

const theme = {
  token: {
    colorPrimary: '#4B0082',
    colorText: '#2f1b4d',
    colorTextSecondary: '#5e4b78',
    colorBgLayout: '#ffffff',
    colorBgContainer: '#fbf9ff',
    colorBgElevated: '#ffffff',
    colorBorder: '#ddd2ec',
    colorBorderSecondary: '#eee6f5',
    borderRadius: 10,
    fontFamily:
      'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  },
};

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing');

createRoot(root).render(
  <StrictMode>
    <ConfigProvider theme={theme}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ConfigProvider>
  </StrictMode>,
);
