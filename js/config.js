// GEO tanu баптаулары.
// firebase — Firebase консолінен алынған веб-қосымша конфигі (жария мәлімет, құпия емес).
// null болса, сайт аккаунтсыз жұмыс істейді (прогресс тек браузерде).
window.GEO_CONFIG = {
  firebase: {
    apiKey: "AIzaSyAV7pTc5W8wO6Pg-L_Cx6tshvv6qXP9Y7c",
    authDomain: "geotanu-dc316.firebaseapp.com",
    projectId: "geotanu-dc316",
    storageBucket: "geotanu-dc316.firebasestorage.app",
    messagingSenderId: "178179424620",
    appId: "1:178179424620:web:7e5e2d054c09dc00cdb349",
  },
  // Премиум сұрағанда оқушы жазатын байланыс (мысалы, WhatsApp сілтемесі). Бос болса, батырма көрсетілмейді.
  contact: "https://wa.me/77071997014?text=" + encodeURIComponent("Сәлеметсіз бе! GEO tanu сайтында премиум алғым келеді."),
  emailDomain: "phone.geotanu.app",
  // Мұғалімнің «Құпия сөзді қалпына келтіру» батырмасы: functions/resetStudentPassword жарияланғанда true (Blaze тарифі керек)
  passwordReset: false,
};
