import HomePage from './pages/HomePage';
import { LanguageProvider } from './i18n/LanguageContext';
import './styles/global.css';

function App() {
  return (
    <LanguageProvider>
      <HomePage />
    </LanguageProvider>
  );
}

export default App;
