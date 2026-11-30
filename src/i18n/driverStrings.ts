import { IssueType, Language } from '../../shared/types';

export interface LanguageMeta {
  code: Language;
  englishName: string;
  nativeLabel: string;
  speechCode: string;
}

export const ALL_LANGUAGES: LanguageMeta[] = [
  { code: 'hi', englishName: 'Hindi', nativeLabel: 'हिन्दी', speechCode: 'hi-IN' },
  { code: 'kn', englishName: 'Kannada', nativeLabel: 'ಕನ್ನಡ', speechCode: 'kn-IN' },
  { code: 'en', englishName: 'English', nativeLabel: 'English', speechCode: 'en-IN' },
  { code: 'ta', englishName: 'Tamil', nativeLabel: 'தமிழ்', speechCode: 'ta-IN' },
  { code: 'te', englishName: 'Telugu', nativeLabel: 'తెలుగు', speechCode: 'te-IN' },
  { code: 'mr', englishName: 'Marathi', nativeLabel: 'मराठी', speechCode: 'mr-IN' },
  { code: 'ml', englishName: 'Malayalam', nativeLabel: 'മലയാളം', speechCode: 'ml-IN' },
  { code: 'bn', englishName: 'Bengali', nativeLabel: 'বাংলা', speechCode: 'bn-IN' },
  { code: 'gu', englishName: 'Gujarati', nativeLabel: 'ગુજરાતી', speechCode: 'gu-IN' },
  { code: 'pa', englishName: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', speechCode: 'pa-IN' },
];

export const SPEECH_LOCALE: Record<Language, string> = {
  hi: 'hi-IN',
  kn: 'kn-IN',
  en: 'en-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  mr: 'mr-IN',
  ml: 'ml-IN',
  bn: 'bn-IN',
  gu: 'gu-IN',
  pa: 'pa-IN',
};

export interface SamplePhrase {
  issue: IssueType;
  label: string;
  transcript: string;
}

export interface DriverLocaleStrings {
  title: string;
  subtitle: string;
  micHint: string;
  tapToSpeak: string;
  listening: string;
  tapToStop: string;
  typeInstead: string;
  useVoice: string;
  placeholder: string;
  sendReport: string;
  samplesHeading: string;
  transcriptLabel: string;
  readbackTitle: string;
  playAudio: string;
  yesLog: string;
  noRetry: string;
  statusUnderstood: string;
  statusNotified: string;
  statusReplacement: string;
  statusEscalation: string;
  reportAnother: string;
  micDeniedTitle: string;
  micDeniedDesc: string;
  speechUnsupported: string;
  truckLabel: string;
  locationLabel: string;
  issueLabel: string;
  confidenceLabel: string;
}

const DRIVER_STRINGS_MAP: Partial<Record<Language, DriverLocaleStrings>> & {
  en: DriverLocaleStrings;
} = {
  hi: {
    title: 'ड्राइवर आवाज़ सहायता',
    subtitle: 'अपनी भाषा में बोलें — हम तुरंत मैनेजर को सूचना भेजेंगे',
    micHint: 'Chrome उपयोग करें और माइक्रोफ़ोन की अनुमति दें।',
    tapToSpeak: 'बोलने के लिए दबाएं',
    listening: 'सुन रहे हैं... अभी बोलें',
    tapToStop: 'रोकने के लिए दबाएं',
    typeInstead: 'लिखकर बताएं',
    useVoice: 'माइक से बोलें',
    placeholder: 'जैसे: मेरी गाड़ी KA01AB1234 तुमकुर के पास खराब हो गई है...',
    sendReport: 'विवरण जांचें',
    samplesHeading: 'त्वरित उदाहरण (टैप करें):',
    transcriptLabel: 'आपने कहा:',
    readbackTitle: 'कृपया पुष्टि करें — क्या यह सही है?',
    playAudio: 'फिर से सुनें',
    yesLog: 'हाँ, सही है — मैनेजर को भेजें',
    noRetry: 'नहीं, दोबारा बोलें',
    statusUnderstood: 'समझ लिया गया',
    statusNotified: 'मैनेजर को सूचना भेजी गई',
    statusReplacement: 'बदली ड्राइवर की व्यवस्था की जा रही है',
    statusEscalation: 'अभी आपको सीधे आपके मैनेजर से जोड़ रहे हैं',
    reportAnother: 'नई समस्या दर्ज करें',
    micDeniedTitle: 'माइक्रोफ़ोन अनुमति नहीं मिली',
    micDeniedDesc: 'ब्राउज़र के एड्रेस बार में लॉक आइकन पर क्लिक करके माइक्रोफ़ोन की अनुमति दें, या नीचे "लिखकर बताएं" का उपयोग करें।',
    speechUnsupported: 'इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है। कृपया Chrome उपयोग करें या नीचे लिखकर भेजें।',
    truckLabel: 'ट्रक',
    locationLabel: 'स्थान',
    issueLabel: 'समस्या',
    confidenceLabel: 'विश्वसनीयता',
  },
  kn: {
    title: 'ಚಾಲಕರ ಧ್ವನಿ ಸಹಾಯ',
    subtitle: 'ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ ಮಾತನಾಡಿ — ತಕ್ಷಣ ಮ್ಯಾನೇಜರ್‌ಗೆ ಮಾಹಿತಿ ಹೋಗುತ್ತದೆ',
    micHint: 'Chrome ಬಳಸಿ ಮತ್ತು ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ನೀಡಿ.',
    tapToSpeak: 'ಮಾತನಾಡಲು ಒತ್ತಿ',
    listening: 'ಕೇಳಿಸಿಕೊಳ್ಳುತ್ತಿದೆ... ಈಗ ಮಾತನಾಡಿ',
    tapToStop: 'ನಿಲ್ಲಿಸಲು ಒತ್ತಿ',
    typeInstead: 'ಟೈಪ್ ಮಾಡಿ ತಿಳಿಸಿ',
    useVoice: 'ಮೈಕ್ ಬಳಸಿ',
    placeholder: 'ಉದಾ: ನನ್ನ ಟ್ರಕ್ KA01AB1234 ತುಮಕೂರು ಹತ್ತಿರ ಕೆಟ್ಟು ನಿಂತಿದೆ...',
    sendReport: 'ವಿವರ ಪರಿಶೀಲಿಸಿ',
    samplesHeading: 'ತ್ವರಿತ ಉದಾಹರಣೆಗಳು (ಒತ್ತಿ):',
    transcriptLabel: 'ನೀವು ಹೇಳಿದ್ದು:',
    readbackTitle: 'ದಯವಿಟ್ಟು ಖಚಿತಪಡಿಸಿ — ಇದು ಸರಿಯೇ?',
    playAudio: 'ಮತ್ತೆ ಕೇಳಿ',
    yesLog: 'ಹೌದು, ಸರಿ ಇದೆ — ಮ್ಯಾನೇಜರ್‌ಗೆ ಕಳುಹಿಸಿ',
    noRetry: 'ಇಲ್ಲ, ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ',
    statusUnderstood: 'ಅರ್ಥವಾಯಿತು',
    statusNotified: 'ಮ್ಯಾನೇಜರ್‌ಗೆ ತಿಳಿಸಲಾಗಿದೆ',
    statusReplacement: 'ಬದಲಿ ಚಾಲಕರ ವ್ಯವಸ್ಥೆ ಮಾಡಲಾಗುತ್ತಿದೆ',
    statusEscalation: 'ಈಗಲೇ ನಿಮ್ಮನ್ನು ನಿಮ್ಮ ಮ್ಯಾನೇಜರ್‌ಗೆ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ',
    reportAnother: 'ಹೊಸ ದೂರು ದಾಖಲಿಸಿ',
    micDeniedTitle: 'ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ',
    micDeniedDesc: 'ಬ್ರೌಸರ್ ವಿಳಾಸ ಪಟ್ಟಿಯಲ್ಲಿ ಮೈಕ್ರೋಫೋನ್ ಅನುಮತಿ ನೀಡಿ ಅಥವಾ ಕೆಳಗೆ ಟೈಪ್ ಮಾಡಿ ತಿಳಿಸಿ.',
    speechUnsupported: 'ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಇನ್‌ಪುಟ್ ಲಭ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು Chrome ಬಳಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
    truckLabel: 'ಟ್ರಕ್',
    locationLabel: 'ಸ್ಥಳ',
    issueLabel: 'ಸಮಸ್ಯೆ',
    confidenceLabel: 'ನಿಖರತೆ',
  },
  ta: {
    title: 'ஓட்டுநர் குரல் உதவி',
    subtitle: 'உங்கள் மொழியில் பேசுங்கள் — மேலாளருக்கு உடனே தகவல் அனுப்பப்படும்',
    micHint: 'Chrome பயன்படுத்தி மைக்ரோஃபோன் அனுமதி அளிக்கவும்.',
    tapToSpeak: 'பேச அழுத்தவும்',
    listening: 'கேட்கிறது... இப்போது பேசுங்கள்',
    tapToStop: 'நிறுத்த அழுத்தவும்',
    typeInstead: 'டைப் செய்து அனுப்பவும்',
    useVoice: 'மைக் பயன்படுத்தவும்',
    placeholder: 'எ.கா: என் லாரி KA01AB1234 தும்கூர் அருகே பழுதாகிவிட்டது...',
    sendReport: 'விவரத்தை சரிபார்க்கவும்',
    samplesHeading: 'மாதிரி வாக்கியங்கள் (தட்டவும்):',
    transcriptLabel: 'நீங்கள் கூறியது:',
    readbackTitle: 'உறுதிப்படுத்தவும் — இது சரியா?',
    playAudio: 'மீண்டும் கேட்கவும்',
    yesLog: 'ஆம், சரி — மேலாளருக்கு அனுப்பு',
    noRetry: 'இல்லை, மீண்டும் முயற்சி',
    statusUnderstood: 'புரிந்துகொள்ளப்பட்டது',
    statusNotified: 'மேலாளருக்கு தகவல் அனுப்பப்பட்டது',
    statusReplacement: 'மாற்று ஓட்டுநர் ஏற்பாடு செய்யப்படுகிறது',
    statusEscalation: 'இப்போது உங்கள் மேலாளருடன் இணைக்கிறோம்',
    reportAnother: 'புதிய புகார் பதிவு செய்க',
    micDeniedTitle: 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது',
    micDeniedDesc: 'உலாவி முகவரி பட்டியில் மைக்ரோஃபோன் அனுமதி அளிக்கவும் அல்லது கீழே டைப் செய்யவும்.',
    speechUnsupported: 'குரல் உள்ளீடு கிடைக்கவில்லை. Chrome பயன்படுத்தவும் அல்லது டைப் செய்யவும்.',
    truckLabel: 'லாரி',
    locationLabel: 'இடம்',
    issueLabel: 'பிரச்சனை',
    confidenceLabel: 'நம்பகத்தன்மை',
  },
  te: {
    title: 'డ్రైవర్ వాయిస్ సహాయం',
    subtitle: 'మీ భాషలో మాట్లాడండి — వెంటనే మేనేజర్‌కు సమాచారం వెళుతుంది',
    micHint: 'Chrome ఉపయోగించండి మరియు మైక్రోఫోన్ అనుమతి ఇవ్వండి.',
    tapToSpeak: 'మాట్లాడటానికి నొక్కండి',
    listening: 'వింటోంది... ఇప్పుడు మాట్లాడండి',
    tapToStop: 'ఆపడానికి నొక్కండి',
    typeInstead: 'టైప్ చేసి పంపండి',
    useVoice: 'మైక్ ఉపయోగించండి',
    placeholder: 'ఉదా: నా ట్రక్ KA01AB1234 తుమకూరు దగ్గర బ్రేక్‌డౌన్ అయింది...',
    sendReport: 'వివరాలు చూడండి',
    samplesHeading: 'నమూనా వాక్యాలు (నొక్కండి):',
    transcriptLabel: 'మీరు చెప్పింది:',
    readbackTitle: 'దయచేసి నిర్ధారించండి — ఇది సరైనదేనా?',
    playAudio: 'మళ్ళీ వినండి',
    yesLog: 'అవును, సరైనదే — మేనేజర్‌కు పంపండి',
    noRetry: 'కాదు, మళ్ళీ చెప్పండి',
    statusUnderstood: 'అర్థమైంది',
    statusNotified: 'మేనేజర్‌కు సమాచారం పంపబడింది',
    statusReplacement: 'బదులు డ్రైవర్‌ను ఏర్పాటు చేస్తున్నాము',
    statusEscalation: 'ఇప్పుడే మిమ్మల్ని మీ మేనేజర్‌తో కలుపుతున్నాము',
    reportAnother: 'మరో సమస్య నమోదు చేయండి',
    micDeniedTitle: 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది',
    micDeniedDesc: 'బ್ರౌజర్ అడ్రస్ బార్‌లో మైక్రోఫోన్ అనుమతి ఇవ్వండి లేదా కింద టైప్ చేయండి.',
    speechUnsupported: 'వాయిస్ ఇన్‌పుట్ అందుబాటులో లేదు. Chrome వాడండి లేదా టైప్ చేయండి.',
    truckLabel: 'ట్రక్',
    locationLabel: 'స్థలం',
    issueLabel: 'సమస్య',
    confidenceLabel: 'ఖచ్చితత్వం',
  },
  en: {
    title: 'Driver Voice Assist',
    subtitle: 'Speak in your language — we alert your fleet manager in seconds',
    micHint: 'Use Chrome and allow the microphone.',
    tapToSpeak: 'Tap to Speak',
    listening: 'Listening... speak clearly',
    tapToStop: 'Tap to Stop',
    typeInstead: 'Type instead',
    useVoice: 'Use microphone',
    placeholder: 'e.g. Truck KA01AB1234 broke down near Tumakuru on NH48...',
    sendReport: 'Review Report',
    samplesHeading: 'Quick sample phrases (tap to test):',
    transcriptLabel: 'Heard transcript:',
    readbackTitle: 'Confirm details — is this correct?',
    playAudio: 'Read aloud again',
    yesLog: 'Yes, Correct — Notify Manager',
    noRetry: 'No, Try Again',
    statusUnderstood: 'Understood',
    statusNotified: 'Manager notified',
    statusReplacement: 'Replacement being arranged',
    statusEscalation: 'Connecting you to your manager now',
    reportAnother: 'Report Another Issue',
    micDeniedTitle: 'Microphone permission denied',
    micDeniedDesc: 'Allow microphone access from your browser address bar, or tap "Type instead" below.',
    speechUnsupported: 'Browser speech recognition is unavailable here. Use Chrome or type your message below.',
    truckLabel: 'Truck',
    locationLabel: 'Location',
    issueLabel: 'Issue',
    confidenceLabel: 'Confidence',
  },
};

export function getDriverStrings(lang: Language): DriverLocaleStrings {
  return DRIVER_STRINGS_MAP[lang] ?? DRIVER_STRINGS_MAP.en;
}

const SAMPLE_PHRASES_MAP: Partial<Record<Language, SamplePhrase[]>> & {
  en: SamplePhrase[];
} = {
  hi: [
    {
      issue: 'breakdown',
      label: 'गाड़ी खराब (Breakdown)',
      transcript: 'मेरी गाड़ी KA01AB1234 तुमकुर के पास NH48 पर खराब हो गई है, इंजन से धुआं आ रहा है।',
    },
    {
      issue: 'driver_unavailable',
      label: 'ड्राइवर तबीयत खराब (Relief)',
      transcript: 'सर मुझे तेज बुखार है, होसूर के पास TN24JK5582 आगे नहीं चला सकता, बदली ड्राइवर भेज दीजिए।',
    },
    {
      issue: 'delay',
      label: 'ट्रैफिक जाम (Delay)',
      transcript: 'वेल्लोर टोल के पास बहुत बड़ा जाम है, गाड़ी KA02EF9012 को एक घंटा देरी होगी।',
    },
    {
      issue: 'missing_goods',
      label: 'सामान कम (Missing Cargo)',
      transcript: 'बेंगलुरु गोदाम से मैसूर जाते समय ट्रक KA09CD4821 के दो बॉक्स गायब हैं।',
    },
    {
      issue: 'accident',
      label: 'एक्सीडेंट (Accident)',
      transcript: 'होसूर NH44 पर ट्रक TN24JK5582 का एक्सीडेंट हो गया है, कृपया तुरंत मदद भेजें।',
    },
  ],
  kn: [
    {
      issue: 'breakdown',
      label: 'ಬ್ರೇಕ್‌ಡೌನ್ (Breakdown)',
      transcript: 'ನನ್ನ ಟ್ರಕ್ KA01AB1234 ತುಮಕೂರು ಹತ್ತಿರ NH48 ನಲ್ಲಿ ಟೈರ್ ಪಂಕ್ಚರ್ ಆಗಿ ಕೆಟ್ಟು ನಿಂತಿದೆ.',
    },
    {
      issue: 'driver_unavailable',
      label: 'ಚಾಲಕ ಅನಾರೋಗ್ಯ (Relief)',
      transcript: 'ಸರ್ ನನಗೆ ಜ್ವರ ಬಂದಿದೆ, ಹೊಸೂರು ಹತ್ತಿರ TN24JK5582 ಓಡಿಸಲು ಆಗಲ್ಲ, ಬದಲಿ ಚಾಲಕರನ್ನು ಕಳುಹಿಸಿ.',
    },
    {
      issue: 'delay',
      label: 'ಟ್ರಾಫಿಕ್ ವಿಳಂಬ (Delay)',
      transcript: 'ಚೆನ್ನೈ ಹೈವೇ ಟೋಲ್ ಹತ್ತಿರ ಭಾರೀ ಟ್ರಾಫಿಕ್ ಜಾಮ್ ಇದೆ, KA02EF9012 ತಡವಾಗುತ್ತದೆ.',
    },
    {
      issue: 'missing_goods',
      label: 'ಸಾಮಾನು ಕಾಣೆಯಾಗಿದೆ (Missing)',
      transcript: 'ಮೈಸೂರು ಮಾರ್ಗದಲ್ಲಿ KA09CD4821 ಟ್ರಕ್‌ನ ಎರಡು ಬಾಕ್ಸ್ ಕಾಣೆಯಾಗಿದೆ.',
    },
    {
      issue: 'accident',
      label: 'ಅಪಘಾತ (Accident)',
      transcript: 'ಹೊಸೂರು NH44 ಹತ್ತಿರ TN24JK5582 ಟ್ರಕ್ ಅಪಘಾತವಾಗಿದೆ, ತಕ್ಷಣ ಸಹಾಯ ಮಾಡಿ.',
    },
  ],
  ta: [
    {
      issue: 'breakdown',
      label: 'பழுது / பஞ்சர் (Breakdown)',
      transcript: 'என் லாரி KA01AB1234 தும்கூர் அருகே NH48 சாலையில் பஞ்சர் ஆகி நின்றுவிட்டது.',
    },
    {
      issue: 'driver_unavailable',
      label: 'மாற்று ஓட்டுநர் (Relief)',
      transcript: 'சார் எனக்கு காய்ச்சல், ஓசூர் அருகே TN24JK5582 ஓட்ட முடியாது, மாற்று ஓட்டுநர் அனுப்புங்கள்.',
    },
    {
      issue: 'delay',
      label: 'போக்குவரத்து தாமதம் (Delay)',
      transcript: 'வேலூர் டோல் அருகே டிராபிக் நெரிசல், KA02EF9012 ஒரு மணி நேரம் தாமதமாகும்.',
    },
    {
      issue: 'missing_goods',
      label: 'சரக்கு குறைவு (Missing)',
      transcript: 'மைசூர் வழியில் KA09CD4821 லாரியில் இரண்டு பெட்டி காணவில்லை.',
    },
    {
      issue: 'accident',
      label: 'விபத்து (Accident)',
      transcript: 'ஓசூர் NH44 சாலையில் TN24JK5582 விபத்து ஏற்பட்டுள்ளது, உடனே உதவி செய்யுங்கள்.',
    },
  ],
  te: [
    {
      issue: 'breakdown',
      label: 'బ్రేక్‌డౌన్ (Breakdown)',
      transcript: 'నా ట్రక్ KA01AB1234 తుమకూరు దగ్గర NH48 పై పంక్చర్ అయి ఆగిపోయింది.',
    },
    {
      issue: 'driver_unavailable',
      label: 'డ్రైవర్ అనారోగ్యం (Relief)',
      transcript: 'సార్ నాకు జ్వరం వచ్చింది, హోసూరు దగ్గర TN24JK5582 నడపలేను, బదులు డ్రైవర్‌ను పంపండి.',
    },
    {
      issue: 'delay',
      label: 'ట్రాఫిక్ ఆలస్యం (Delay)',
      transcript: 'హైదరాబాద్ NH44 టోల్ దగ్గర ట్రాఫిక్ జామ్ ఉంది, KA02EF9012 ఆలస్యం అవుతుంది.',
    },
    {
      issue: 'missing_goods',
      label: 'సరుకు కనిపించడం లేదు (Missing)',
      transcript: 'మైసూరు దారిలో KA09CD4821 ట్రక్ లో రెండు బాక్స్‌లు కనిపించడం లేదు.',
    },
    {
      issue: 'accident',
      label: 'ప్రమాదం (Accident)',
      transcript: 'హోసూరు NH44 పై TN24JK5582 ట్రక్ ప్రమాదం జరిగింది, వెంటనే సహాయం పంపండి.',
    },
  ],
  en: [
    {
      issue: 'breakdown',
      label: 'Breakdown',
      transcript: 'Truck KA01AB1234 broke down near Tumakuru on NH48 with an engine overheating fault.',
    },
    {
      issue: 'driver_unavailable',
      label: 'Driver Unavailable',
      transcript: 'Driver Suresh has sudden fever near Hosur for TN24JK5582 and needs immediate relief.',
    },
    {
      issue: 'delay',
      label: 'Delay / Traffic',
      transcript: 'Heavy toll jam on Chennai NH48 corridor, KA02EF9012 is delayed by 45 minutes.',
    },
    {
      issue: 'missing_goods',
      label: 'Missing Goods',
      transcript: 'Two sealed cargo crates are missing from KA09CD4821 on the Mysuru NH275 trip.',
    },
    {
      issue: 'accident',
      label: 'Accident (Escalates)',
      transcript: 'Urgent accident on NH44 near Hosur involving truck TN24JK5582, highway lane blocked.',
    },
  ],
};

export function getSamplePhrases(lang: Language): SamplePhrase[] {
  return SAMPLE_PHRASES_MAP[lang] ?? SAMPLE_PHRASES_MAP.en;
}

export const ISSUE_DISPLAY: Record<IssueType, string> = {
  breakdown: 'Breakdown',
  driver_unavailable: 'Driver Unavailable',
  delay: 'Route Delay',
  missing_goods: 'Missing Cargo',
  accident: 'Accident',
  sos: 'SOS Emergency',
  other: 'Assistance Needed',
};
