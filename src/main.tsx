import ReactDOM from 'react-dom/client'
// 화면 전체를 본명조(Noto Serif KR) 한 가족으로 통일한다. 굵기만 바꿔 쓴다.
import '@fontsource/noto-serif-kr/400.css'
import '@fontsource/noto-serif-kr/700.css'
import '@fontsource/noto-serif-kr/900.css'
import App from './App'
import './index.css'

// StrictMode는 카메라와 아두이노 연결을 두 번 열어서 뺐다.
ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
