import ReactDOM from 'react-dom/client'
// 큰 글자: Oswald(가짜 키릴에 쓸 키릴 글자 포함) / 본문: Special Elite(타자기)
import '@fontsource/oswald/500.css'
import '@fontsource/oswald/700.css'
import '@fontsource/special-elite/400.css'
import App from './App'
import './index.css'

// StrictMode는 카메라와 아두이노 연결을 두 번 열어서 뺐다.
ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
