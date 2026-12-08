// Supabase 설정
// Supabase 대시보드 > Project Settings > API Keys 에서 복사해 따옴표 안에 붙여 넣는다.
// Publishable key(또는 anon key)는 브라우저에 공개되도록 만들어진 키라 여기에 적어도 된다.
// secret key(service_role)는 절대 넣지 않는다.
export const SUPABASE_URL = 'https://kmsgxqcinswrnyfzhclv.supabase.co'
export const SUPABASE_KEY = 'sb_publishable_L0kSBrh822X9nrwDu40jcg_UH454Kur'

// 폰으로 보내는 사진 크기와 간격
export const FRAME_WIDTH = 320
export const FRAME_INTERVAL_MS = 500

// 사람 인식 설정
export const DETECT_MIN_SCORE = 0.5
export const DETECT_INTERVAL_MS = 150
export const LOST_AFTER_MS = 1500

// 아두이노 통신 속도(아두이노 코드의 Serial.begin 값과 같아야 한다)
export const SERIAL_BAUD = 9600
