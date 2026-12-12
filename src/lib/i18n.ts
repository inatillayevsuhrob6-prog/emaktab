import type { Language } from '../types/nexus.ts';

export interface Translations {
  brandName: string;
  tagline: string;
  nav: {
    overview: string;
    accounts: string;
    liveBrowser: string;
    aiAssistant: string;
    executionCenter: string;
    activityHistory: string;
    apiSettings: string;
    securitySettings: string;
  };
  auth: {
    signInTitle: string;
    signInSubtitle: string;
    signInWithGoogle: string;
    signingIn: string;
    vaultSetupTitle: string;
    vaultSetupSubtitle: string;
    vaultUnlockTitle: string;
    vaultUnlockSubtitle: string;
    passphraseLabel: string;
    confirmPassphraseLabel: string;
    passphrasePlaceholder: string;
    createVaultBtn: string;
    unlockVaultBtn: string;
    lockVaultBtn: string;
    logoutBtn: string;
    passphraseMinLength: string;
    passphraseMismatch: string;
    wrongPassphrase: string;
    signedInAs: string;
    encryptionNote: string;
    step1Label: string;
    step2Label: string;
    feature1Title: string;
    feature1Desc: string;
    feature2Title: string;
    feature2Desc: string;
    feature3Title: string;
    feature3Desc: string;
    strengthWeak: string;
    strengthMedium: string;
    strengthStrong: string;
    googleTab: string;
    loginTab: string;
    signInMode: string;
    registerMode: string;
    savedGoogleLabel: string;
    continueAsSavedGoogle: string;
    switchGoogleAccount: string;
    forgetSavedAccount: string;
    loginOrEmailLabel: string;
    loginOrEmailPlaceholder: string;
    loginOrEmailHint: string;
    accountPasswordLabel: string;
    confirmAccountPasswordLabel: string;
    fullNameOptionalLabel: string;
    fullNamePlaceholder: string;
    signInAccountBtn: string;
    createAccountBtn: string;
    creatingAccount: string;
    accountPasswordMinLength: string;
    accountPasswordMismatch: string;
    rememberedLoginBtn: string;
    stageTitles: [string, string, string];
    stageDescs: [string, string, string];
    nodeLabels: [string, string, string];
    providerEnableTitle: string;
    providerEnableSteps: [string, string, string];
    openFirebaseConsoleBtn: string;
    copyConsoleUrlBtn: string;
    copiedUrlLabel: string;
    orUseGoogleBtn: string;
    workspaceOfflineTitle: string;
    workspaceOfflineDesc: string;
    retryConnectionBtn: string;
    retryingConnectionBtn: string;
    quickEnterGoogleBtn: string;
    forgotVaultTitle: string;
    resetVaultBtn: string;
    resettingVaultBtn: string;
    resetVaultHint: string;
    switchToCreateHint: string;
    signOutAndSwitch: string;
    rememberVaultDeviceLabel: string;
  };
  common: {
    save: string;
    cancel: string;
    edit: string;
    delete: string;
    connect: string;
    disconnect: string;
    reconnect: string;
    refresh: string;
    loading: string;
    searchPlaceholder: string;
    all: string;
    close: string;
    openSplitView: string;
    closeSplitView: string;
    noData: string;
    never: string;
    secondsAgo: string;
  };
  statuses: {
    disconnected: string;
    connecting: string;
    requires_action: string;
    connected: string;
    paused: string;
    error: string;
    planning: string;
    awaiting_confirmation: string;
    running: string;
    completed: string;
    failed: string;
    stopped: string;
    queued: string;
    skipped: string;
  };
  overview: {
    title: string;
    subtitle: string;
    totalAccounts: string;
    connectedAccounts: string;
    disconnectedAccounts: string;
    activeOperations: string;
    completedOperations: string;
    sessionDistribution: string;
    recentActivity: string;
    quickLaunchTitle: string;
    quickConnectAll: string;
    openLiveWindow: string;
    openAiConsole: string;
    emptyAccountsHint: string;
  };
  accounts: {
    title: string;
    subtitle: string;
    addAccount: string;
    bulkImportBtn: string;
    bulkImportTitle: string;
    bulkImportDesc: string;
    bulkImportPlaceholder: string;
    bulkImportSubmit: string;
    bulkParsedLabel: string;
    editAccount: string;
    connectAll: string;
    labelField: string;
    labelPlaceholder: string;
    usernameField: string;
    usernamePlaceholder: string;
    passwordField: string;
    passwordPlaceholder: string;
    passwordKeepHint: string;
    rememberAccount: string;
    rememberHint: string;
    saveAccount: string;
    showPassword: string;
    hidePassword: string;
    lastLogin: string;
    portalVisitLabel: string;
    nexusLoginLabel: string;
    deviceMobile: string;
    deviceDesktop: string;
    deviceUnknown: string;
    inspectLoginBtn: string;
    recentLoginsTitle: string;
    status: string;
    actions: string;
    viewLive: string;
    emptyTitle: string;
    emptyDesc: string;
    deleteConfirmTitle: string;
    deleteConfirmDesc: string;
    ephemeralTitle: string;
    ephemeralDesc: string;
    startSession: string;
    vaultBadge: string;
    sessionOnlyBadge: string;
    saveToVaultOnConnect: string;
    savePasswordAction: string;
    noAccountsForBatch: string;
    noRememberedBatchError: string;
    unrememberedBanner: string;
    labelUsernameRequired: string;
    passwordRequiredForRemembered: string;
    bulkEnterValidLine: string;
    batchStartedToast: string;
    batchPartialToast: string;
  };
  scheduler: {
    title: string;
    subtitle: string;
    enableLabel: string;
    dailyTimeLabel: string;
    timezoneLabel: string;
    visitFeedLabel: string;
    keepOpenLabel: string;
    keepOpenHint: string;
    saveScheduleBtn: string;
    runAllNowBtn: string;
    lastRunLabel: string;
    armedBadge: string;
    disarmedBadge: string;
    batchTitle: string;
    autoFollowLabel: string;
    pauseBatch: string;
    resumeBatch: string;
    stopBatch: string;
    progressLabel: string;
    succeededLabel: string;
    actionRequiredLabel: string;
    failedLabel: string;
    speedEngineLabel: string;
    batchDurationLabel: string;
  };
  liveBrowser: {
    windowTitle: string;
    subtitle: string;
    selectAccount: string;
    noActiveSessions: string;
    noActiveDesc: string;
    currentUrl: string;
    currentOperation: string;
    start: string;
    pause: string;
    resume: string;
    stop: string;
    reload: string;
    browseGradesBtn: string;
    timelineTitle: string;
    interactiveHelp: string;
    typeInputPlaceholder: string;
    sendText: string;
    sendWithEnter: string;
    captchaBanner: string;
    solveCaptchaBtn: string;
    frameWaiting: string;
    batchStripTitle: string;
    autoCaptchaOn: string;
    autoCaptchaOff: string;
    openAutomationSettings: string;
  };
  ai: {
    assistantTitle: string;
    assistantSubtitle: string;
    executionTitle: string;
    executionSubtitle: string;
    selectTargetAccount: string;
    sanitizedContextTitle: string;
    sanitizedContextNote: string;
    promptPlaceholder: string;
    generatePlanBtn: string;
    planningBusy: string;
    quickCommands: string[];
    noGroqKeyNotice: string;
    goToApiSettings: string;
    taskPlan: string;
    currentTask: string;
    completedSteps: string;
    pendingSteps: string;
    failedSteps: string;
    duration: string;
    browserConnection: string;
    realtimeLogs: string;
    completionReport: string;
    confirmationTitle: string;
    confirmationDesc: string;
    approveExecute: string;
    rejectCancel: string;
    noRunsTitle: string;
    noRunsDesc: string;
  };
  history: {
    title: string;
    subtitle: string;
    category: string;
    action: string;
    account: string;
    details: string;
    timestamp: string;
    clearHistory: string;
    categories: {
      all: string;
      auth: string;
      vault: string;
      browser: string;
      ai: string;
      security: string;
    };
  };
  apiSettings: {
    title: string;
    subtitle: string;
    groqKeyLabel: string;
    groqKeyPlaceholder: string;
    savedKeyHint: string;
    saveApiKey: string;
    testConnection: string;
    apiStatus: string;
    modelSelection: string;
    serverStorageNote: string;
    statusConnected: string;
    statusUntested: string;
    statusError: string;
    latencyLabel: string;
    builtInActiveBadge: string;
    builtInActiveDesc: string;
    optionalGroqTitle: string;
  };
  securitySettings: {
    title: string;
    subtitle: string;
    changePassphraseTitle: string;
    currentPassphrase: string;
    newPassphrase: string;
    confirmNewPassphrase: string;
    updatePassphraseBtn: string;
    sessionTimeoutTitle: string;
    sessionTimeoutDesc: string;
    minutesUnit: string;
    isolationTitle: string;
    isolationItems: string[];
    vaultLockedBanner: string;
  };
  automationSettings: {
    title: string;
    subtitle: string;
    activeStatus: string;
    manualStatus: string;
    autoSolveTitle: string;
    autoSolveDesc: string;
    autoRefreshTitle: string;
    autoRefreshDesc: string;
    autoBrowseTitle: string;
    autoBrowseDesc: string;
    maxAttemptsTitle: string;
    maxAttemptsDesc: string;
    attemptsUnit: string;
    saveBtn: string;
    savedToast: string;
    shortcutBtn: string;
    speedTitle: string;
    speedDesc: string;
    speedLevels: [string, string, string, string, string];
    parallelWorkersLabel: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  uz: {
    brandName: 'EMAKTAB NEXUS AI',
    tagline: 'BITTA BOSHQARUV MARKAZI. BARCHA RUXSAT ETILGAN HISOBLAR. SUN’IY INTELLEKT BILAN.',
    nav: {
      overview: 'Umumiy ko‘rinish',
      accounts: 'Hisoblarim',
      liveBrowser: 'Jonli brauzer',
      aiAssistant: 'AI yordamchi',
      executionCenter: 'Ijro markazi',
      activityHistory: 'Faoliyat tarixi',
      apiSettings: 'API sozlamalari',
      securitySettings: 'Xavfsizlik',
    },
    auth: {
      signInTitle: 'Boshqaruv markaziga xavfsiz kirish',
      signInSubtitle: 'Google hisobingiz yoki shaxsiy login va parolingiz bilan kiring — 30+ eMaktab hisoblarini boshqaring va jonli Playwright sessiyalarini kuzating.',
      signInWithGoogle: 'Google orqali kirish',
      signingIn: 'Kirilmoqda...',
      vaultSetupTitle: 'Asosiy ombor parolini yarating',
      vaultSetupSubtitle: 'Ushbu parol barcha o‘quvchi parollari va Groq API kalitingizni AES-256-GCM bilan shifrlash uchun ishlatiladi.',
      vaultUnlockTitle: 'Shifrlangan omborni ochish',
      vaultUnlockSubtitle: 'Saqlangan hisoblar va kunlik avtomatik kirish dvigatelini faollashtirish uchun asosiy parolingizni kiriting.',
      passphraseLabel: 'Asosiy ombor paroli',
      confirmPassphraseLabel: 'Parolni tasdiqlang',
      passphrasePlaceholder: 'Kamida 8 ta belgi kiriting',
      createVaultBtn: 'Omborni yaratish va ochish',
      unlockVaultBtn: 'Omborni ochish',
      lockVaultBtn: 'Omborni qulflash',
      logoutBtn: 'Xavfsiz chiqish',
      passphraseMinLength: 'Parol kamida 8 ta belgidan iborat bo‘lishi kerak.',
      passphraseMismatch: 'Kiritilgan parollar mos kelmadi.',
      wrongPassphrase: 'Asosiy parol noto‘g‘ri.',
      signedInAs: 'Kirilgan hisob',
      encryptionNote: 'Parollar va sessiya kukilari hech qachon Groq API ga yuborilmaydi.',
      step1Label: '01. Google identifikatsiya',
      step2Label: '02. Asosiy AES-256 ombor',
      feature1Title: '30+ hisobga bir bosishda kirish',
      feature1Desc: 'Barcha o‘quvchi hisoblari navbat bilan haqiqiy Chromium oynasida ulanadi va tasdiqlanadi.',
      feature2Title: 'Har kunlik avtomatik jadval',
      feature2Desc: 'Belgilangan vaqtda barcha hisoblarga har kuni avtomatik kirib, jonli natijani ko‘rsatadi.',
      feature3Title: 'To‘liq izolyatsiya va xavfsizlik',
      feature3Desc: 'Har bir o‘quvchi alohida brauzer kontekstida ishlaydi; ma’lumotlar AES-256-GCM da shifrlanadi.',
      strengthWeak: 'Zaif',
      strengthMedium: 'O‘rtacha',
      strengthStrong: 'Kuchli',
      googleTab: 'Google hisob',
      loginTab: 'Login / Parol',
      signInMode: 'Kirish',
      registerMode: 'Hisob yaratish',
      savedGoogleLabel: 'Avval kirilgan Google hisob',
      continueAsSavedGoogle: 'Shu Google hisob bilan kirish',
      switchGoogleAccount: 'Boshqa Google hisob bilan kirish',
      forgetSavedAccount: 'Tozalash',
      loginOrEmailLabel: 'Login yoki Email',
      loginOrEmailPlaceholder: 'suhrob7 yoki name@gmail.com',
      loginOrEmailHint: 'Istalgan login (masalan: suhrob7) yoki haqiqiy email kiriting',
      accountPasswordLabel: 'Kirish paroli',
      confirmAccountPasswordLabel: 'Parolni tasdiqlang',
      fullNameOptionalLabel: 'Ismingiz (ixtiyoriy)',
      fullNamePlaceholder: 'Masalan: Suhrobjon',
      signInAccountBtn: 'Hisobga kirish',
      createAccountBtn: 'Yangi hisob yaratish',
      creatingAccount: 'Hisob yaratilmoqda...',
      accountPasswordMinLength: 'Kirish paroli kamida 6 ta belgidan iborat bo‘lishi kerak.',
      accountPasswordMismatch: 'Kiritilgan kirish parollari mos kelmadi.',
      rememberedLoginBtn: 'Oxirgi loginni to‘ldirish',
      stageTitles: ['Moslashuvchan Kirish', 'AES-256 Ombor', 'Jonli eMaktab & AI'],
      stageDescs: [
        'Bir bosishda avvalgi Google hisob bilan davom eting yoki yangi login va parol yarating.',
        'Barcha 30+ o‘quvchi parollari faqat sizning maxfiy ombor kalitingiz bilan shifrlanadi.',
        'Har kuni avtomatik eMaktab kirishi, baholarni o‘tkazib ko‘rsatish va AI nazorati.',
      ],
      nodeLabels: ['01. Kirish', '02. AES-256', '03. eMaktab'],
      providerEnableTitle: 'Login/Parol yaratishni Firebase Console’da yoqing (10 soniya)',
      providerEnableSteps: [
        'Quyidagi Firebase Console tugmasini bosing (Authentication → Sign-in method).',
        '«Email/Password» qatorini tanlab yoqing (Enable) va Save bosing.',
        'Shu yerga qaytib «Yangi hisob yaratish» tugmasini yana bosing.',
      ],
      openFirebaseConsoleBtn: 'Firebase Console’ni ochish',
      copyConsoleUrlBtn: 'Havolani nusxalash',
      copiedUrlLabel: 'Nusxalandi',
      orUseGoogleBtn: 'Yoki hoziroq Google bilan kiring',
      workspaceOfflineTitle: 'Bulutli baza bilan aloqa uzildi',
      workspaceOfflineDesc: 'Cloud Firestore serveriga 10 soniyada ulanib bo‘lmadi (internet yoki brauzer himoyasi to‘sqinlik qilayotgan bo‘lishi mumkin).',
      retryConnectionBtn: 'Qayta ulanish',
      retryingConnectionBtn: 'Ulanmoqda...',
      quickEnterGoogleBtn: '1 bosishda kirish (avtomatik ombor)',
      forgotVaultTitle: 'Parolni unutdingizmi?',
      resetVaultBtn: 'Omborni tiklash va darhol kirish',
      resettingVaultBtn: 'Tiklanmoqda...',
      resetVaultHint: 'Eski ombor parolini eslay olmasangiz, bir bosishda yangilab tizimga kiring.',
      switchToCreateHint: 'Bu login bilan hisob hali ochilmaganmi? Shu ma’lumotlar bilan yangi hisob yaratish →',
      signOutAndSwitch: 'Akkauntdan chiqish / Boshqa hisob',
      rememberVaultDeviceLabel: 'Shu qurilmada eslab qolish (keyingi safar avtomatik ochiladi)',
    },
    common: {
      save: 'Saqlash',
      cancel: 'Bekor qilish',
      edit: 'Tahrirlash',
      delete: 'O‘chirish',
      connect: 'Ulash',
      disconnect: 'Uzish',
      reconnect: 'Qayta ulash',
      refresh: 'Yangilash',
      loading: 'Yuklanmoqda...',
      searchPlaceholder: 'Qidirish...',
      all: 'Barchasi',
      close: 'Yopish',
      openSplitView: 'Ikki oynali jonli rejim',
      closeSplitView: 'Ikki oynani yopish',
      noData: 'Ma’lumot mavjud emas',
      never: 'Hali kirilmagan',
      secondsAgo: 'soniya oldin',
    },
    statuses: {
      disconnected: 'Ulanmagan',
      connecting: 'Ulanmoqda',
      requires_action: 'Tasdiq talab etiladi',
      connected: 'Ulangan',
      paused: 'Pauzada',
      error: 'Xatolik',
      planning: 'Rejalashtirilmoqda',
      awaiting_confirmation: 'Tasdiqlash kutilmoqda',
      running: 'Bajarilmoqda',
      completed: 'Yakunlandi',
      failed: 'Muvaffaqiyatsiz',
      stopped: 'To‘xtatildi',
      queued: 'Navbatda',
      skipped: 'O‘tkazib yuborildi',
    },
    overview: {
      title: 'Boshqaruv markazi umumiy ko‘rinishi',
      subtitle: 'Saqlangan eMaktab hisoblari, kunlik avto-kirish jadvali va jonli brauzer sessiyalari.',
      totalAccounts: 'Jami saqlangan hisoblar',
      connectedAccounts: 'Ulangan hisoblar',
      disconnectedAccounts: 'Ulanmagan hisoblar',
      activeOperations: 'Faol jarayonlar',
      completedOperations: 'Yakunlangan jarayonlar',
      sessionDistribution: 'Hisoblar ulanish holati',
      recentActivity: 'So‘nggi xavfsizlik va tizim faoliyati',
      quickLaunchTitle: 'Tezkor boshqaruv',
      quickConnectAll: 'Barchasini ulash (navbat)',
      openLiveWindow: 'Jonli brauzerni ochish',
      openAiConsole: 'AI yordamchini ochish',
      emptyAccountsHint: 'Boshlash uchun «Hisoblarim» bo‘limiga eMaktab hisobingizni qo‘shing.',
    },
    accounts: {
      title: 'Mening eMaktab hisoblarim',
      subtitle: 'Har bir o‘quvchi hisobi alohida Playwright kontekstida va AES-256 shifrlangan omborda saqlanadi.',
      addAccount: 'Hisob qo‘shish',
      bulkImportBtn: 'Ro‘yxatdan yuklash (30+)',
      bulkImportTitle: 'Ko‘plab hisoblarni birdaniga qo‘shish',
      bulkImportDesc: 'Har bir qatorga bittadan hisob yozing: Ism/Yorliq, login, parol (vergul, nuqta-vergul yoki | bilan ajratilgan).',
      bulkImportPlaceholder: 'Aliyev Vali, aliyevvali2010, Parol123!\nKarimova Dilnoza, karimovadilnoza, Parol456!',
      bulkImportSubmit: 'Barcha hisoblarni shifrlab saqlash',
      bulkParsedLabel: 'Aniqlangan hisoblar soni',
      editAccount: 'Hisobni tahrirlash',
      connectAll: 'Barchasiga kirish',
      labelField: 'Hisob nomi (o‘quvchi ismi)',
      labelPlaceholder: 'Masalan: 7-A · Aliyev Vali',
      usernameField: 'eMaktab login / foydalanuvchi nomi',
      usernamePlaceholder: 'Login yoki telefon raqami',
      passwordField: 'eMaktab paroli',
      passwordPlaceholder: 'Parolni kiriting',
      passwordKeepHint: 'Joriy shifrlangan parolni saqlab qolish uchun bo‘sh qoldiring',
      rememberAccount: 'Parolni shifrlangan omborda eslab qolish',
      rememberHint: 'Kunlik avto-kirish va «Barchasiga kirish» uchun yoqilgan bo‘lishi kerak.',
      saveAccount: 'Hisobni saqlash',
      showPassword: 'Parolni ko‘rsatish',
      hidePassword: 'Parolni yashirish',
      lastLogin: 'Oxirgi kirish',
      portalVisitLabel: 'eMaktab kirishi',
      nexusLoginLabel: 'Nexus kirishi',
      deviceMobile: 'Telefondan (Mobil)',
      deviceDesktop: 'Kompyuterdan',
      deviceUnknown: 'Qurilma ko‘rsatilmagan',
      inspectLoginBtn: 'Kirish va qurilmani tekshirish',
      recentLoginsTitle: 'eMaktab oxirgi kirish tarixi',
      status: 'Ulanish holati',
      actions: 'Amallar',
      viewLive: 'Jonli ko‘rish',
      emptyTitle: 'Hali eMaktab hisoblari qo‘shilmagan',
      emptyDesc: 'Bitta yoki birdaniga 30 ta o‘quvchi hisobini qo‘shib, xavfsiz jonli kirishni ishga tushiring.',
      deleteConfirmTitle: 'Hisobni o‘chirish',
      deleteConfirmDesc: 'Ushbu hisob va uning shifrlangan ma’lumotlari ombordan o‘chiriladi.',
      ephemeralTitle: 'Bir martalik sessiya paroli',
      ephemeralDesc: 'Ushbu hisob paroli omborda saqlanmagan. Ulanish uchun parolni kiriting.',
      startSession: 'Sessiyani boshlash',
      vaultBadge: 'AES-256 ombor',
      sessionOnlyBadge: 'Parol saqlanmagan',
      saveToVaultOnConnect: 'Parolni shifrlangan omborga ham saqlash («Barchasiga kirish» ishlashi uchun)',
      savePasswordAction: 'Parolni saqlash',
      noAccountsForBatch: 'Avval kamida bitta eMaktab hisobini qo‘shing.',
      noRememberedBatchError: 'Saqlangan parolli hisob topilmadi. «Barchasiga kirish» ishlashi uchun hisoblarga parol saqlang («Parolni saqlash» yoki tahrirlash orqali).',
      unrememberedBanner: 'Ba’zi hisoblarning paroli omborda saqlanmagan — ularga parol saqlasangiz «Barchasiga kirish» va kunlik avto-kirish avtomatik ishlaydi.',
      labelUsernameRequired: 'Hisob nomi va login kiritilishi shart.',
      passwordRequiredForRemembered: 'Parolni omborda eslab qolish uchun hisob parolini kiriting.',
      bulkEnterValidLine: 'Kamida bitta to‘g‘ri qator kiriting (Ism, login, parol).',
      batchStartedToast: '{count} ta hisob navbatga qo‘shildi.',
      batchPartialToast: '{count} ta saqlangan hisob ulanishga qo‘shildi ({skipped} ta parolsiz hisob o‘tkazib yuborildi).',
    },
    scheduler: {
      title: 'Kunlik avtomatik kirish jadvali',
      subtitle: 'Har kuni belgilangan vaqtda barcha saqlangan hisoblarga ketma-ket haqiqiy kirishni bajaradi va jonli ekranda ko‘rsatadi.',
      enableLabel: 'Kunlik avto-kirishni yoqish',
      dailyTimeLabel: 'Har kunlik kirish vaqti',
      timezoneLabel: 'Vaqt mintaqasi',
      visitFeedLabel: 'Kirgandan so‘ng eMaktab bosh sahifasi va baholarni o‘tkazib ko‘rsatish',
      keepOpenLabel: 'Kirgandan keyin barcha brauzerlarni ochiq qoldirish',
      keepOpenHint: '20–30+ hisob uchun o‘chirib qo‘yish tavsiya etiladi: tizim kirganini tasdiqlaydi, jonli tasvirni saqlaydi va xotirani bo‘shatadi.',
      saveScheduleBtn: 'Jadvalni saqlash',
      runAllNowBtn: 'Hozir hammasiga kirish',
      lastRunLabel: 'Oxirgi kunlik bajarilish',
      armedBadge: 'Avto-jadval faol',
      disarmedBadge: 'Jadval o‘chiq',
      batchTitle: 'Jonli ommaviy kirish navbati',
      autoFollowLabel: 'Faol hisob ekranini avtomatik kuzatish',
      pauseBatch: 'Navbatni pauza qilish',
      resumeBatch: 'Davom ettirish',
      stopBatch: 'To‘xtatish',
      progressLabel: 'Jarayon',
      succeededLabel: 'Kirdi',
      actionRequiredLabel: 'Tasdiq kerak',
      failedLabel: 'Xato',
      speedEngineLabel: 'Tezlik',
      batchDurationLabel: 'Vaqt',
    },
    liveBrowser: {
      windowTitle: 'LIVE BROWSER ACTIVITY',
      subtitle: 'Haqiqiy Playwright Chromium sessiyasi: jonli ekran oqimi, manzil va interaktiv boshqaruv.',
      selectAccount: 'Hisobni tanlang',
      noActiveSessions: 'Faol brauzer sessiyasi yo‘q',
      noActiveDesc: 'Haqiqiy emaktab.uz oynasini ko‘rish uchun hisobni tanlab «Boshlash» tugmasini bosing.',
      currentUrl: 'Joriy URL manzil',
      currentOperation: 'Joriy amal',
      start: 'Boshlash',
      pause: 'Pauza',
      resume: 'Davom ettirish',
      stop: 'To‘xtatish',
      reload: 'Qayta yuklash',
      browseGradesBtn: 'Baholarni strelkadan ko‘rish',
      timelineTitle: 'Jonli faoliyat xronologiyasi',
      interactiveHelp: 'CAPTCHA yoki 2FA uchun ekrandagi maydonni bosing va matn yuboring:',
      typeInputPlaceholder: 'Matn yoki CAPTCHA belgilarini kiriting...',
      sendText: 'Yuborish',
      sendWithEnter: 'Yuborish + Enter',
      captchaBanner: 'eMaktab qo‘shimcha xavfsizlik tekshiruvi (CAPTCHA yoki 2FA) talab qilmoqda. Tekshiruvni quyidagi haqiqiy oynada yakunlang.',
      solveCaptchaBtn: 'AI bilan kodni o‘qish',
      frameWaiting: 'Brauzer tasviri kutilmoqda...',
      batchStripTitle: 'Hisoblar jonli navbati (ko‘rish uchun bosing)',
      autoCaptchaOn: 'AI Avto-tasdiq: Yoqilgan',
      autoCaptchaOff: 'AI Avto-tasdiq: O‘chiq',
      openAutomationSettings: 'Sozlamalar',
    },
    ai: {
      assistantTitle: 'Nexus AI yordamchi',
      assistantSubtitle: 'Tabiiy tildagi buyruqlarni xavfsiz qadam-baqadam rejaga aylantiradi.',
      executionTitle: 'AI EXECUTION CENTER',
      executionSubtitle: 'AI tomonidan tuzilgan reja, qadamlar holati, davomiylik va jonli jurnallar.',
      selectTargetAccount: 'Maqsadli hisobni tanlang',
      sanitizedContextTitle: 'Xavfsiz kontekst chegarasi',
      sanitizedContextNote: 'AI ga faqat hisob nomi, ulanish holati va ko‘rinadigan sahifa tuzilmasi yuboriladi. Parollar, kukilar va tokenlar hech qachon yuborilmaydi.',
      promptPlaceholder: 'Masalan: Tanlangan hisobimga ulanib, baholarim va dars jadvalimni tekshir...',
      generatePlanBtn: 'Reja tuzish va bajarish',
      planningBusy: 'AI reja tuzmoqda...',
      quickCommands: [
        'Tanlangan hisobimga ulaning.',
        'eMaktab bosh sahifasini oching.',
        'Mavjud baholarni ko‘rsating.',
        'Dars jadvalini tekshiring.',
        'So‘nggi bildirishnomalarni ko‘rsating.',
      ],
      noGroqKeyNotice: 'AI dvigateli tayyor emas. API sozlamalarini tekshiring.',
      goToApiSettings: 'API sozlamalariga o‘tish',
      taskPlan: 'AI tuzgan reja',
      currentTask: 'Joriy vazifa',
      completedSteps: 'Yakunlangan',
      pendingSteps: 'Kutilmoqda',
      failedSteps: 'Xato',
      duration: 'Davomiylik',
      browserConnection: 'Brauzer aloqasi',
      realtimeLogs: 'Real vaqt jurnallari',
      completionReport: 'Yakuniy hisobot',
      confirmationTitle: 'Foydalanuvchi tasdig‘i talab qilinadi',
      confirmationDesc: 'Ushbu reja hisobga kirish yoki ma’lumotga ta’sir qiluvchi amalni o‘z ichiga oladi. Davom etishni tasdiqlaysizmi?',
      approveExecute: 'Tasdiqlash va bajarish',
      rejectCancel: 'Bekor qilish',
      noRunsTitle: 'Hali AI bajarilish jarayoni yo‘q',
      noRunsDesc: 'AI yordamchidan buyruq yuboring — barcha qadamlar shu yerda jonli ko‘rinadi.',
    },
    history: {
      title: 'Faoliyat va audit tarixi',
      subtitle: 'Har bir kirish, ombor o‘zgarishi, brauzer ulanishi va AI bajarilishining xavfsiz qaydlari.',
      category: 'Toifa',
      action: 'Amal',
      account: 'Hisob',
      details: 'Tafsilotlar',
      timestamp: 'Vaqt',
      clearHistory: 'Tarixni tozalash',
      categories: {
        all: 'Barchasi',
        auth: 'Autentifikatsiya',
        vault: 'Ombor',
        browser: 'Brauzer',
        ai: 'AI ijro',
        security: 'Xavfsizlik',
      },
    },
    apiSettings: {
      title: 'AI va API sozlamalari',
      subtitle: 'O‘rnatilgan AI avtomatik ishlaydi. Istasangiz qo‘shimcha Groq API kalitini ham ulashingiz mumkin.',
      groqKeyLabel: 'Groq API kaliti (Ixtiyoriy)',
      groqKeyPlaceholder: 'gsk_... kalitingizni kiriting (ixtiyoriy)',
      savedKeyHint: 'Saqlangan kalit',
      saveApiKey: 'API kalitni saqlash',
      testConnection: 'Ulanishni tekshirish',
      apiStatus: 'API holati',
      modelSelection: 'Model tanlash',
      serverStorageNote: 'Kalit xavfsiz tarzda shifrlangan va faqat server tomonidagi so‘rovlarda ishlatiladi.',
      statusConnected: 'Ulangan',
      statusUntested: 'Tekshirilmagan',
      statusError: 'Xatolik',
      latencyLabel: 'Kechikish',
      builtInActiveBadge: 'O‘rnatilgan AI faol — alohida API kalit shart emas',
      builtInActiveDesc: 'AI yordamchi serverdagi o‘rnatilgan dvigatel orqali darhol ishlaydi. Groq kaliti faqat ixtiyoriy qo‘shimcha model sifatida ishlatiladi.',
      optionalGroqTitle: 'Ixtiyoriy Groq API ulanishi',
    },
    securitySettings: {
      title: 'Xavfsizlik sozlamalari',
      subtitle: 'Asosiy ombor paroli, sessiya muddati va izolyatsiya siyosatini boshqaring.',
      changePassphraseTitle: 'Asosiy ombor parolini yangilash',
      currentPassphrase: 'Joriy asosiy parol',
      newPassphrase: 'Yangi asosiy parol',
      confirmNewPassphrase: 'Yangi parolni tasdiqlang',
      updatePassphraseBtn: 'Parolni yangilash va qayta shifrlash',
      sessionTimeoutTitle: 'Sessiyaning avtomatik tugash vaqti',
      sessionTimeoutDesc: 'Faolsizlik davridan so‘ng shifrlangan ombor avtomatik qulflanadi va faol brauzer sessiyalari yopiladi.',
      minutesUnit: 'daqiqa',
      isolationTitle: 'Amaldagi xavfsizlik mexanizmlari',
      isolationItems: [
        'Har bir eMaktab hisobi uchun alohida izolyatsiyalangan Playwright BrowserContext',
        'AES-256-GCM shifrlash va scrypt kalit hosil qilish',
        'Groq AI ga parollar, kukilar va tokenlarni yuborishni qat’iy bloklash',
        'Har bir muhim amal uchun foydalanuvchi tasdig‘i va to‘liq audit jurnali',
      ],
      vaultLockedBanner: 'Ombor qulflangan',
    },
    automationSettings: {
      title: 'Pro avtomatlashtirish va AI tasdiq kodi',
      subtitle: 'eMaktab kirishidagi CAPTCHA rasmlarini foydalanuvchidan so‘ramasdan avtomatik o‘qish va yuborish qoidalarini boshqaring.',
      activeStatus: 'Avto-kiritish faol',
      manualStatus: 'Qo‘lda tasdiqlash',
      autoSolveTitle: 'AI tasdiq kodini so‘ramasdan avtomatik kiritish',
      autoSolveDesc: 'Yoqilganda AI eMaktab CAPTCHA kodini o‘zi o‘qiydi, maydonga yozadi va darhol tizimga kiradi.',
      autoRefreshTitle: 'Xatolik bo‘lsa CAPTCHA rasmini yangilab qayta o‘qish',
      autoRefreshDesc: 'Birinchi urinishda kod mos kelmasa, CAPTCHA yangilanadi va AI yangi tasvirni qayta o‘qiydi.',
      autoBrowseTitle: 'Kirgandan so‘ng baholarni avtomatik ko‘rib chiqish',
      autoBrowseDesc: 'Har bir muvaffaqiyatli kirishdan keyin kundalik va baholar lentasi avtomatik ko‘rsatiladi.',
      maxAttemptsTitle: 'AI qayta urinishlar chuqurligi',
      maxAttemptsDesc: 'Bir sessiya davomida tasdiq kodini avtomatik o‘qish uchun ruxsat etilgan maksimal urinishlar soni.',
      attemptsUnit: 'urinish',
      saveBtn: 'Avtomatlashtirishni saqlash',
      savedToast: 'Avtomatlashtirish sozlamalari saqlandi',
      shortcutBtn: 'Avto-tasdiq sozlamalarini ochish',
      speedTitle: 'Tezlik dvigateli (1x — 5x Turbo)',
      speedDesc: 'Bir vaqtda parallel ishlaydigan brauzerlar soni va kechikishlarni boshqaradi. 5x rejimida 5 tagacha hisob bir vaqtda ulanadi.',
      speedLevels: ['1x Oddiy', '2x Tez', '3x Pro', '4x Ultra', '5x Turbo'],
      parallelWorkersLabel: '{n} ta parallel oqim',
    },
  },
  en: {
    brandName: 'EMAKTAB NEXUS AI',
    tagline: 'ONE CONTROL CENTER. ALL YOUR AUTHORIZED ACCOUNTS. POWERED BY AI.',
    nav: {
      overview: 'Overview',
      accounts: 'My Accounts',
      liveBrowser: 'Live Browser',
      aiAssistant: 'AI Assistant',
      executionCenter: 'Execution Center',
      activityHistory: 'Activity History',
      apiSettings: 'API Settings',
      securitySettings: 'Security Settings',
    },
    auth: {
      signInTitle: 'Enterprise Control Center Access',
      signInSubtitle: 'Sign in with your Google account or a personal login & password to manage 30+ eMaktab accounts and stream live Playwright sessions.',
      signInWithGoogle: 'Continue with Google',
      signingIn: 'Signing in...',
      vaultSetupTitle: 'Create Master Vault Passphrase',
      vaultSetupSubtitle: 'Your passphrase derives the AES-256-GCM key protecting saved eMaktab passwords and your Groq API key.',
      vaultUnlockTitle: 'Unlock Encrypted Vault',
      vaultUnlockSubtitle: 'Enter your Master Vault Passphrase to decrypt credentials in server session memory and arm daily auto-login.',
      passphraseLabel: 'Master Vault Passphrase',
      confirmPassphraseLabel: 'Confirm Passphrase',
      passphrasePlaceholder: 'Minimum 8 characters',
      createVaultBtn: 'Create & Unlock Vault',
      unlockVaultBtn: 'Unlock Vault',
      lockVaultBtn: 'Lock Vault',
      logoutBtn: 'Secure Logout',
      passphraseMinLength: 'Passphrase must be at least 8 characters long.',
      passphraseMismatch: 'Passphrases do not match.',
      wrongPassphrase: 'Incorrect Master Vault Passphrase.',
      signedInAs: 'Signed in as',
      encryptionNote: 'Passwords, cookies, and session tokens are never transmitted to Groq API.',
      step1Label: '01. Google Identity',
      step2Label: '02. AES-256 Master Vault',
      feature1Title: '30+ Accounts in One Batch',
      feature1Desc: 'Queue dozens of student accounts and stream every real Playwright login live on screen.',
      feature2Title: 'Daily Automated Schedule',
      feature2Desc: 'Automatically authenticate all remembered accounts every day at your configured local time.',
      feature3Title: 'Zero-Leakage Isolation',
      feature3Desc: 'Isolated Chromium contexts per account with AES-256-GCM encryption and CAPTCHA passthrough.',
      strengthWeak: 'Weak',
      strengthMedium: 'Moderate',
      strengthStrong: 'Strong',
      googleTab: 'Google Account',
      loginTab: 'Login / Password',
      signInMode: 'Sign In',
      registerMode: 'Create Account',
      savedGoogleLabel: 'Previously signed-in Google account',
      continueAsSavedGoogle: 'Continue with this Google account',
      switchGoogleAccount: 'Use another Google account',
      forgetSavedAccount: 'Forget',
      loginOrEmailLabel: 'Login or Email',
      loginOrEmailPlaceholder: 'suhrob7 or name@gmail.com',
      loginOrEmailHint: 'Enter a custom login handle (e.g. suhrob7) or any email address',
      accountPasswordLabel: 'Account Password',
      confirmAccountPasswordLabel: 'Confirm Password',
      fullNameOptionalLabel: 'Display Name (optional)',
      fullNamePlaceholder: 'e.g. Suhrobjon',
      signInAccountBtn: 'Sign In',
      createAccountBtn: 'Create Account',
      creatingAccount: 'Creating account...',
      accountPasswordMinLength: 'Password must be at least 6 characters long.',
      accountPasswordMismatch: 'Account passwords do not match.',
      rememberedLoginBtn: 'Fill last used login',
      stageTitles: ['Flexible Sign-In', 'AES-256 Vault', 'Live eMaktab & AI'],
      stageDescs: [
        'Resume your previous Google session in one click or register a dedicated login & password.',
        'Every student credential stays encrypted with AES-256-GCM under your Master Vault key.',
        'Automated daily eMaktab logins, grade inspection, and live Chromium + AI control.',
      ],
      nodeLabels: ['01. Identity', '02. AES-256', '03. eMaktab'],
      providerEnableTitle: 'Enable Email/Password in Firebase Console (10 seconds)',
      providerEnableSteps: [
        'Open Firebase Console below (Authentication → Sign-in method).',
        'Click Email/Password, switch Enable ON, and click Save.',
        'Return here and press Create Account again — works immediately.',
      ],
      openFirebaseConsoleBtn: 'Open Firebase Console',
      copyConsoleUrlBtn: 'Copy Link',
      copiedUrlLabel: 'Copied',
      orUseGoogleBtn: 'Or sign in now with Google',
      workspaceOfflineTitle: 'Cloud Database Unreachable',
      workspaceOfflineDesc: 'Could not reach Cloud Firestore within 10 seconds (often caused by unstable internet, VPN, or browser privacy blockers).',
      retryConnectionBtn: 'Retry Connection',
      retryingConnectionBtn: 'Reconnecting...',
      quickEnterGoogleBtn: 'One-Click Enter (Auto Vault)',
      forgotVaultTitle: 'Forgot passphrase?',
      resetVaultBtn: 'Reset Vault & Enter Now',
      resettingVaultBtn: 'Resetting vault...',
      resetVaultHint: 'Reset your vault key in one click if you do not remember your previous passphrase.',
      switchToCreateHint: 'No account with this login yet? Create a new account with these credentials →',
      signOutAndSwitch: 'Sign Out / Switch Account',
      rememberVaultDeviceLabel: 'Remember on this device (auto-unlock next time)',
    },
    common: {
      save: 'Save',
      cancel: 'Cancel',
      edit: 'Edit',
      delete: 'Delete',
      connect: 'Connect',
      disconnect: 'Disconnect',
      reconnect: 'Reconnect',
      refresh: 'Refresh',
      loading: 'Loading...',
      searchPlaceholder: 'Search...',
      all: 'All',
      close: 'Close',
      openSplitView: 'Split Live Dock',
      closeSplitView: 'Close Split Dock',
      noData: 'No data available',
      never: 'Never',
      secondsAgo: 's ago',
    },
    statuses: {
      disconnected: 'Disconnected',
      connecting: 'Connecting',
      requires_action: 'Action Required',
      connected: 'Connected',
      paused: 'Paused',
      error: 'Error',
      planning: 'Planning',
      awaiting_confirmation: 'Awaiting Confirmation',
      running: 'Running',
      completed: 'Completed',
      failed: 'Failed',
      stopped: 'Stopped',
      queued: 'Queued',
      skipped: 'Skipped',
    },
    overview: {
      title: 'Control Center Overview',
      subtitle: 'Real-time operational metrics across your encrypted account vault, daily auto-login schedule, and live sessions.',
      totalAccounts: 'Total Saved Accounts',
      connectedAccounts: 'Connected Accounts',
      disconnectedAccounts: 'Disconnected Accounts',
      activeOperations: 'Active Operations',
      completedOperations: 'Completed Operations',
      sessionDistribution: 'Account Connection Breakdown',
      recentActivity: 'Recent Audit & Activity',
      quickLaunchTitle: 'Quick Actions',
      quickConnectAll: 'Connect All Accounts',
      openLiveWindow: 'Open Live Browser',
      openAiConsole: 'Open AI Assistant',
      emptyAccountsHint: 'Add your first authorized eMaktab account under My Accounts to begin.',
    },
    accounts: {
      title: 'My Authorized eMaktab Accounts',
      subtitle: 'Each account operates inside an isolated Playwright BrowserContext with AES-256-GCM credential protection.',
      addAccount: 'Add Account',
      bulkImportBtn: 'Bulk Import (30+)',
      bulkImportTitle: 'Bulk Import Student Accounts',
      bulkImportDesc: 'Enter one account per line using Label, username, password (separated by comma, semicolon, or pipe).',
      bulkImportPlaceholder: 'Aliyev Vali, aliyevvali2010, Pass123!\nKarimova Dilnoza, karimovadilnoza, Pass456!',
      bulkImportSubmit: 'Encrypt & Save All Accounts',
      bulkParsedLabel: 'Parsed accounts',
      editAccount: 'Edit Account',
      connectAll: 'Connect All',
      labelField: 'Account Label',
      labelPlaceholder: 'e.g. 7-A · Aliyev Vali',
      usernameField: 'eMaktab Username / Login',
      usernamePlaceholder: 'Enter login or phone number',
      passwordField: 'eMaktab Password',
      passwordPlaceholder: 'Enter account password',
      passwordKeepHint: 'Leave blank to preserve current encrypted password',
      rememberAccount: 'Remember Account in Encrypted Vault',
      rememberHint: 'Required for Daily Auto-Login and one-click Connect All.',
      saveAccount: 'Save Account',
      showPassword: 'Show password',
      hidePassword: 'Hide password',
      lastLogin: 'Last Login',
      portalVisitLabel: 'eMaktab Activity',
      nexusLoginLabel: 'Nexus Login',
      deviceMobile: 'Mobile Phone',
      deviceDesktop: 'Desktop Browser',
      deviceUnknown: 'Device not listed',
      inspectLoginBtn: 'Check Login & Device',
      recentLoginsTitle: 'Recent eMaktab Logins',
      status: 'Status',
      actions: 'Actions',
      viewLive: 'Live View',
      emptyTitle: 'No saved eMaktab accounts yet',
      emptyDesc: 'Add individual accounts or bulk-import up to 30+ student accounts to run live isolated logins.',
      deleteConfirmTitle: 'Delete Account',
      deleteConfirmDesc: 'This removes the account and its encrypted credentials from your vault.',
      ephemeralTitle: 'Session Password Required',
      ephemeralDesc: 'This account does not have a saved password yet. Enter its password to connect.',
      startSession: 'Connect Session',
      vaultBadge: 'AES-256 Vault',
      sessionOnlyBadge: 'No saved password',
      saveToVaultOnConnect: 'Also save password in encrypted vault (enables Connect All)',
      savePasswordAction: 'Save Password',
      noAccountsForBatch: 'Add at least one eMaktab account first.',
      noRememberedBatchError: 'No accounts with saved passwords found. Save a password on your accounts so Connect All can log in automatically.',
      unrememberedBanner: 'Some accounts do not have a saved password yet. Save their passwords so Connect All and Daily Auto-Login can sign in automatically.',
      labelUsernameRequired: 'Account label and username are required.',
      passwordRequiredForRemembered: 'Enter the account password to remember it in the encrypted vault.',
      bulkEnterValidLine: 'Enter at least one valid line (Label, username, password).',
      batchStartedToast: 'Queued {count} accounts for live connection.',
      batchPartialToast: 'Queued {count} saved accounts ({skipped} accounts without saved passwords were skipped).',
    },
    scheduler: {
      title: 'Daily Auto-Login Scheduler',
      subtitle: 'Automatically logs into every saved account sequentially each day at your chosen time with live viewport monitoring.',
      enableLabel: 'Enable Daily Auto-Login',
      dailyTimeLabel: 'Daily Trigger Time',
      timezoneLabel: 'Timezone',
      visitFeedLabel: 'Browse eMaktab feed & scroll through student grades after login',
      keepOpenLabel: 'Keep all Chromium contexts open after login',
      keepOpenHint: 'Recommended off for 20–30+ students: verifies real login, saves proof frame, and frees RAM between accounts.',
      saveScheduleBtn: 'Save Daily Schedule',
      runAllNowBtn: 'Run Batch Login Now',
      lastRunLabel: 'Last Scheduled Run',
      armedBadge: 'Scheduler Armed',
      disarmedBadge: 'Scheduler Off',
      batchTitle: 'Live Batch Login Queue',
      autoFollowLabel: 'Auto-follow active student on screen',
      pauseBatch: 'Pause Queue',
      resumeBatch: 'Resume Queue',
      stopBatch: 'Stop Queue',
      progressLabel: 'Progress',
      succeededLabel: 'Connected',
      actionRequiredLabel: 'Action Required',
      failedLabel: 'Failed',
      speedEngineLabel: 'Speed',
      batchDurationLabel: 'Elapsed',
    },
    liveBrowser: {
      windowTitle: 'LIVE BROWSER ACTIVITY',
      subtitle: 'Live isolated Playwright Chromium viewport, real current URL, and interactive user passthrough.',
      selectAccount: 'Select Account',
      noActiveSessions: 'No Active Browser Session',
      noActiveDesc: 'Select an account and click Start to launch a real authenticated emaktab.uz session.',
      currentUrl: 'Current Website URL',
      currentOperation: 'Current Operation',
      start: 'Start',
      pause: 'Pause',
      resume: 'Resume',
      stop: 'Stop',
      reload: 'Reload',
      browseGradesBtn: 'Advance Grades',
      timelineTitle: 'Activity Timeline',
      interactiveHelp: 'Click directly on the live page above or send input for CAPTCHA / 2FA:',
      typeInputPlaceholder: 'Type text or CAPTCHA characters...',
      sendText: 'Send Input',
      sendWithEnter: 'Send + Enter',
      captchaBanner: 'eMaktab requires additional verification (CAPTCHA or 2FA). Complete it directly in the real browser viewport below.',
      solveCaptchaBtn: 'Read Code with AI',
      frameWaiting: 'Waiting for live viewport frame...',
      batchStripTitle: 'Batch Account Queue (click any student to view screen)',
      autoCaptchaOn: 'AI Auto-CAPTCHA: ON',
      autoCaptchaOff: 'AI Auto-CAPTCHA: OFF',
      openAutomationSettings: 'Settings',
    },
    ai: {
      assistantTitle: 'Nexus AI Assistant',
      assistantSubtitle: 'Translates natural language commands into transparent, authorized step-by-step plans.',
      executionTitle: 'AI EXECUTION CENTER',
      executionSubtitle: 'AI-generated task plan, step states, execution duration, browser status, and real-time logs.',
      selectTargetAccount: 'Target Account',
      sanitizedContextTitle: 'Sanitized Context Boundary',
      sanitizedContextNote: 'Only account label, connection status, and visible page structure are shared with the AI engine. Passwords, cookies, and tokens are strictly stripped.',
      promptPlaceholder: 'Ask AI to inspect your connected account, check grades, timetable, or notifications...',
      generatePlanBtn: 'Generate Plan & Run',
      planningBusy: 'Generating AI plan...',
      quickCommands: [
        'Connect to my selected account.',
        'Open my eMaktab dashboard.',
        'Show my available grades.',
        'Check my timetable.',
        'Show the latest notifications.',
      ],
      noGroqKeyNotice: 'Configure an AI engine in API Settings before running AI commands.',
      goToApiSettings: 'Open API Settings',
      taskPlan: 'AI-Generated Task Plan',
      currentTask: 'Current Task',
      completedSteps: 'Completed',
      pendingSteps: 'Pending',
      failedSteps: 'Failed',
      duration: 'Duration',
      browserConnection: 'Browser Connection',
      realtimeLogs: 'Real-Time Logs',
      completionReport: 'Completion Report',
      confirmationTitle: 'Confirmation Required',
      confirmationDesc: 'This plan includes authentication or an action affecting account state. Review the steps and confirm execution.',
      approveExecute: 'Approve & Execute',
      rejectCancel: 'Cancel Run',
      noRunsTitle: 'No AI Execution Runs Yet',
      noRunsDesc: 'Send a natural language command from AI Assistant to inspect live execution plans here.',
    },
    history: {
      title: 'Activity & Audit History',
      subtitle: 'Tamper-evident operational records across authentication, vault changes, browser sessions, and AI runs.',
      category: 'Category',
      action: 'Action',
      account: 'Account',
      details: 'Details',
      timestamp: 'Timestamp',
      clearHistory: 'Clear History',
      categories: {
        all: 'All Events',
        auth: 'Auth',
        vault: 'Vault',
        browser: 'Browser',
        ai: 'AI Execution',
        security: 'Security',
      },
    },
    apiSettings: {
      title: 'AI & API Settings',
      subtitle: 'Built-in server AI works automatically out of the box. Optionally add your own Groq API key for custom Groq models.',
      groqKeyLabel: 'Groq API Key (Optional)',
      groqKeyPlaceholder: 'Enter gsk_... API key (optional)',
      savedKeyHint: 'Stored key',
      saveApiKey: 'Save API Key',
      testConnection: 'Test Connection',
      apiStatus: 'API Status',
      modelSelection: 'Model Selection',
      serverStorageNote: 'Stored encrypted and utilized exclusively by server-side API calls.',
      statusConnected: 'Connected',
      statusUntested: 'Untested',
      statusError: 'Connection Failed',
      latencyLabel: 'Latency',
      builtInActiveBadge: 'Built-in AI Active — No Separate API Key Required',
      builtInActiveDesc: 'The AI Assistant runs immediately out of the box via the built-in server engine. Groq below is completely optional.',
      optionalGroqTitle: 'Optional Custom Groq Provider',
    },
    securitySettings: {
      title: 'Security Settings',
      subtitle: 'Manage Master Vault Passphrase rotation, automatic session expiration, and isolation controls.',
      changePassphraseTitle: 'Rotate Master Vault Passphrase',
      currentPassphrase: 'Current Passphrase',
      newPassphrase: 'New Passphrase',
      confirmNewPassphrase: 'Confirm New Passphrase',
      updatePassphraseBtn: 'Update & Re-Encrypt Vault',
      sessionTimeoutTitle: 'Automatic Session Expiration',
      sessionTimeoutDesc: 'Automatically locks your vault key and closes all active Playwright sessions after inactivity.',
      minutesUnit: 'minutes',
      isolationTitle: 'Active Security Safeguards',
      isolationItems: [
        'Strict per-account Playwright BrowserContext cookie & storage isolation',
        'AES-256-GCM credential encryption with scrypt key derivation',
        'Zero-leakage barrier blocking passwords & tokens from Groq API payloads',
        'Confirmation gate for mutating operations & persistent audit logs',
      ],
      vaultLockedBanner: 'Vault Locked',
    },
    automationSettings: {
      title: 'Pro Automation & AI Verification Engine',
      subtitle: 'Control zero-prompt automatic CAPTCHA reading, smart image refresh retries, and post-login browsing.',
      activeStatus: 'Auto-Submit Active',
      manualStatus: 'Manual Prompt Mode',
      autoSolveTitle: 'Auto-read & submit verification codes without prompting',
      autoSolveDesc: 'When enabled, AI automatically reads eMaktab CAPTCHA characters, fills the field, and submits login immediately.',
      autoRefreshTitle: 'Refresh CAPTCHA image automatically on retry',
      autoRefreshDesc: 'Clicks the CAPTCHA reload icon before retrying so AI gets a fresh, clear verification image.',
      autoBrowseTitle: 'Auto-browse student grades after login',
      autoBrowseDesc: 'Automatically advances through eMaktab feed and diary grades right after sign-in.',
      maxAttemptsTitle: 'AI Retry Depth',
      maxAttemptsDesc: 'Maximum automatic CAPTCHA recognition attempts per session before pausing.',
      attemptsUnit: 'attempts',
      saveBtn: 'Save Automation Settings',
      savedToast: 'Automation settings saved',
      shortcutBtn: 'Configure Auto-CAPTCHA',
      speedTitle: 'Execution Speed Engine (1x — 5x Turbo)',
      speedDesc: 'Controls parallel Playwright worker concurrency and timing compression. At 5x, up to 5 accounts connect simultaneously.',
      speedLevels: ['1x Standard', '2x Fast', '3x Pro', '4x Ultra', '5x Turbo'],
      parallelWorkersLabel: '{n} parallel workers',
    },
  },
  ru: {
    brandName: 'EMAKTAB NEXUS AI',
    tagline: 'ЕДИНЫЙ ЦЕНТР УПРАВЛЕНИЯ. ВСЕ ВАШИ АВТОРИЗОВАННЫЕ АККАУНТЫ. НА БАЗЕ ИИ.',
    nav: {
      overview: 'Обзор',
      accounts: 'Мои аккаунты',
      liveBrowser: 'Живой браузер',
      aiAssistant: 'ИИ-ассистент',
      executionCenter: 'Центр выполнения',
      activityHistory: 'История действий',
      apiSettings: 'Настройки API',
      securitySettings: 'Безопасность',
    },
    auth: {
      signInTitle: 'Вход в центр управления',
      signInSubtitle: 'Войдите через Google или создайте свой логин и пароль для управления 30+ аккаунтами eMaktab и живых сессий Playwright.',
      signInWithGoogle: 'Войти через Google',
      signingIn: 'Выполняется вход...',
      vaultSetupTitle: 'Создайте мастер-пароль хранилища',
      vaultSetupSubtitle: 'Мастер-пароль используется для шифрования паролей eMaktab и вашего ключа Groq API по стандарту AES-256-GCM.',
      vaultUnlockTitle: 'Разблокировать хранилище',
      vaultUnlockSubtitle: 'Введите мастер-пароль для расшифровки учетных данных и активации ежедневного расписания автовхода.',
      passphraseLabel: 'Мастер-пароль хранилища',
      confirmPassphraseLabel: 'Подтвердите мастер-пароль',
      passphrasePlaceholder: 'Минимум 8 символов',
      createVaultBtn: 'Создать и открыть хранилище',
      unlockVaultBtn: 'Разблокировать',
      lockVaultBtn: 'Заблокировать',
      logoutBtn: 'Безопасный выход',
      passphraseMinLength: 'Пароль должен содержать не менее 8 символов.',
      passphraseMismatch: 'Пароли не совпадают.',
      wrongPassphrase: 'Неверный мастер-пароль хранилища.',
      signedInAs: 'Вы вошли как',
      encryptionNote: 'Пароли, cookie и токены сессий никогда не передаются в Groq API.',
      step1Label: '01. Google-аккаунт',
      step2Label: '02. Мастер-хранилище AES-256',
      feature1Title: '30+ аккаунтов за один запуск',
      feature1Desc: 'Последовательный реальный вход в десятки аккаунтов учеников с живым отображением на экране.',
      feature2Title: 'Ежедневное авто-расписание',
      feature2Desc: 'Автоматический вход во все сохраненные аккаунты каждый день в заданное время.',
      feature3Title: 'Изоляция и шифрование',
      feature3Desc: 'Отдельный контекст Chromium для каждого ученика, шифрование AES-256-GCM и ручной ввод CAPTCHA.',
      strengthWeak: 'Слабый',
      strengthMedium: 'Средний',
      strengthStrong: 'Надежный',
      googleTab: 'Аккаунт Google',
      loginTab: 'Логин и пароль',
      signInMode: 'Вход',
      registerMode: 'Создать аккаунт',
      savedGoogleLabel: 'Ранее использованный аккаунт Google',
      continueAsSavedGoogle: 'Продолжить с этим Google-аккаунтом',
      switchGoogleAccount: 'Выбрать другой аккаунт Google',
      forgetSavedAccount: 'Очистить',
      loginOrEmailLabel: 'Логин или Email',
      loginOrEmailPlaceholder: 'suhrob7 или name@gmail.com',
      loginOrEmailHint: 'Введите удобный логин (например suhrob7) или email',
      accountPasswordLabel: 'Пароль',
      confirmAccountPasswordLabel: 'Подтвердите пароль',
      fullNameOptionalLabel: 'Ваше имя (необязательно)',
      fullNamePlaceholder: 'Например: Сухробжон',
      signInAccountBtn: 'Войти в аккаунт',
      createAccountBtn: 'Создать аккаунт',
      creatingAccount: 'Создание аккаунта...',
      accountPasswordMinLength: 'Пароль должен содержать минимум 6 символов.',
      accountPasswordMismatch: 'Введенные пароли не совпадают.',
      rememberedLoginBtn: 'Подставить последний логин',
      stageTitles: ['Гибкий вход', 'Хранилище AES-256', 'Живой eMaktab и ИИ'],
      stageDescs: [
        'Возвращайтесь в прежний Google-аккаунт в один клик или создайте свой логин и пароль.',
        'Пароли всех 30+ учеников зашифрованы алгоритмом AES-256-GCM под вашим мастер-ключом.',
        'Ежедневный автовход в eMaktab, просмотр оценок, живой экран и ИИ-управление.',
      ],
      nodeLabels: ['01. Вход', '02. AES-256', '03. eMaktab'],
      providerEnableTitle: 'Включите Email/Password в Firebase Console (10 секунд)',
      providerEnableSteps: [
        'Откройте Firebase Console ниже (Authentication → Sign-in method).',
        'Выберите Email/Password, включите переключатель и нажмите Save.',
        'Вернитесь сюда и снова нажмите «Создать аккаунт».',
      ],
      openFirebaseConsoleBtn: 'Открыть Firebase Console',
      copyConsoleUrlBtn: 'Копировать ссылку',
      copiedUrlLabel: 'Скопировано',
      orUseGoogleBtn: 'Или войти через Google сейчас',
      workspaceOfflineTitle: 'Нет связи с облачной базой',
      workspaceOfflineDesc: 'Не удалось подключиться к Cloud Firestore за 10 секунд (возможно, мешает нестабильная сеть, VPN или блокировщик в браузере).',
      retryConnectionBtn: 'Повторить подключение',
      retryingConnectionBtn: 'Подключение...',
      quickEnterGoogleBtn: 'Войти в 1 клик (авто-хранилище)',
      forgotVaultTitle: 'Забыли пароль хранилища?',
      resetVaultBtn: 'Сбросить хранилище и войти',
      resettingVaultBtn: 'Сброс хранилища...',
      resetVaultHint: 'Если не помните старый мастер-пароль, сбросьте хранилище и войдите в один клик.',
      switchToCreateHint: 'Еще нет аккаунта? Создать новый аккаунт с этими данными →',
      signOutAndSwitch: 'Выйти / Сменить аккаунт',
      rememberVaultDeviceLabel: 'Запомнить на этом устройстве (автовход без повторного ввода)',
    },
    common: {
      save: 'Сохранить',
      cancel: 'Отмена',
      edit: 'Изменить',
      delete: 'Удалить',
      connect: 'Подключить',
      disconnect: 'Отключить',
      reconnect: 'Переподключить',
      refresh: 'Обновить',
      loading: 'Загрузка...',
      searchPlaceholder: 'Поиск...',
      all: 'Все',
      close: 'Закрыть',
      openSplitView: 'Двойное окно Live',
      closeSplitView: 'Закрыть двойное окно',
      noData: 'Нет данных',
      never: 'Никогда',
      secondsAgo: 'сек. назад',
    },
    statuses: {
      disconnected: 'Отключен',
      connecting: 'Подключение',
      requires_action: 'Требуется действие',
      connected: 'Подключен',
      paused: 'Пауза',
      error: 'Ошибка',
      planning: 'Планирование',
      awaiting_confirmation: 'Ожидает подтверждения',
      running: 'Выполняется',
      completed: 'Завершено',
      failed: 'Ошибка',
      stopped: 'Остановлено',
      queued: 'В очереди',
      skipped: 'Пропущено',
    },
    overview: {
      title: 'Обзор центра управления',
      subtitle: 'Показатели реального времени по зашифрованным аккаунтам, расписанию автовхода и активным сессиям.',
      totalAccounts: 'Всего аккаунтов',
      connectedAccounts: 'Подключенные аккаунты',
      disconnectedAccounts: 'Отключенные аккаунты',
      activeOperations: 'Активные операции',
      completedOperations: 'Завершенные операции',
      sessionDistribution: 'Статус подключений',
      recentActivity: 'Последние события аудита',
      quickLaunchTitle: 'Быстрые действия',
      quickConnectAll: 'Подключить все',
      openLiveWindow: 'Открыть живой браузер',
      openAiConsole: 'Открыть ИИ-ассистента',
      emptyAccountsHint: 'Добавьте свой первый авторизованный аккаунт в разделе «Мои аккаунты».',
    },
    accounts: {
      title: 'Мои аккаунты eMaktab',
      subtitle: 'Каждый аккаунт работает в изолированном контексте Playwright и защищен шифрованием AES-256-GCM.',
      addAccount: 'Добавить аккаунт',
      bulkImportBtn: 'Массовый импорт (30+)',
      bulkImportTitle: 'Массовое добавление аккаунтов',
      bulkImportDesc: 'Укажите по одному аккаунту на строке: Имя/Метка, логин, пароль (через запятую, точку с запятой или |).',
      bulkImportPlaceholder: 'Алиев Вали, aliyevvali2010, Pass123!\nКаримова Дилноза, karimovadilnoza, Pass456!',
      bulkImportSubmit: 'Зашифровать и сохранить все',
      bulkParsedLabel: 'Распознано аккаунтов',
      editAccount: 'Редактировать аккаунт',
      connectAll: 'Подключить все',
      labelField: 'Название аккаунта',
      labelPlaceholder: 'Например: 7-А · Алиев Вали',
      usernameField: 'Логин eMaktab',
      usernamePlaceholder: 'Введите логин или номер телефона',
      passwordField: 'Пароль eMaktab',
      passwordPlaceholder: 'Введите пароль',
      passwordKeepHint: 'Оставьте пустым, чтобы сохранить текущий зашифрованный пароль',
      rememberAccount: 'Запомнить аккаунт в хранилище',
      rememberHint: 'Необходимо для ежедневного автовхода и массового подключения.',
      saveAccount: 'Сохранить аккаунт',
      showPassword: 'Показать пароль',
      hidePassword: 'Скрыть пароль',
      lastLogin: 'Последний вход',
      portalVisitLabel: 'Вход в eMaktab',
      nexusLoginLabel: 'Вход Nexus',
      deviceMobile: 'С телефона',
      deviceDesktop: 'С компьютера',
      deviceUnknown: 'Устройство не указано',
      inspectLoginBtn: 'Проверить вход и устройство',
      recentLoginsTitle: 'Недавние входы в eMaktab',
      status: 'Статус',
      actions: 'Действия',
      viewLive: 'Live-экран',
      emptyTitle: 'Сохраненных аккаунтов пока нет',
      emptyDesc: 'Добавьте один аккаунт или загрузите список из 30+ учеников для автоматического входа.',
      deleteConfirmTitle: 'Удалить аккаунт',
      deleteConfirmDesc: 'Аккаунт и его зашифрованные учетные данные будут удалены из хранилища.',
      ephemeralTitle: 'Требуется пароль для сессии',
      ephemeralDesc: 'У этого аккаунта ещё не сохранён пароль. Введите пароль для подключения.',
      startSession: 'Запустить сессию',
      vaultBadge: 'AES-256 хранилище',
      sessionOnlyBadge: 'Пароль не сохранён',
      saveToVaultOnConnect: 'Также сохранить пароль в хранилище (для кнопки «Подключить все»)',
      savePasswordAction: 'Сохранить пароль',
      noAccountsForBatch: 'Сначала добавьте хотя бы один аккаунт eMaktab.',
      noRememberedBatchError: 'Нет аккаунтов с сохранёнными паролями. Сохраните пароль у аккаунтов, чтобы работала кнопка «Подключить все».',
      unrememberedBanner: 'У некоторых аккаунтов ещё не сохранён пароль — сохраните их, чтобы «Подключить все» и автовход работали автоматически.',
      labelUsernameRequired: 'Укажите название аккаунта и логин.',
      passwordRequiredForRemembered: 'Введите пароль аккаунта, чтобы сохранить его в хранилище.',
      bulkEnterValidLine: 'Введите хотя бы одну корректную строку (Имя, логин, пароль).',
      batchStartedToast: 'В очередь на вход добавлено аккаунтов: {count}.',
      batchPartialToast: 'В очередь добавлено аккаунтов: {count} (пропущено без пароля: {skipped}).',
    },
    scheduler: {
      title: 'Ежедневное расписание автовхода',
      subtitle: 'Автоматически выполняет реальный последовательный вход во все аккаунты каждый день в указанное время.',
      enableLabel: 'Включить ежедневный автовход',
      dailyTimeLabel: 'Время ежедневного запуска',
      timezoneLabel: 'Часовой пояс',
      visitFeedLabel: 'Открывать ленту eMaktab и пролистывать оценки после входа',
      keepOpenLabel: 'Оставлять все окна Chromium открытыми после входа',
      keepOpenHint: 'Для 20–30+ учеников рекомендуется выключить: вход подтверждается, снимок сохраняется, а память освобождается.',
      saveScheduleBtn: 'Сохранить расписание',
      runAllNowBtn: 'Запустить все сейчас',
      lastRunLabel: 'Последний запуск по расписанию',
      armedBadge: 'Расписание активно',
      disarmedBadge: 'Расписание выкл.',
      batchTitle: 'Живая очередь массового входа',
      autoFollowLabel: 'Автоматически следить за активным экраном',
      pauseBatch: 'Пауза очереди',
      resumeBatch: 'Продолжить',
      stopBatch: 'Остановить',
      progressLabel: 'Прогресс',
      succeededLabel: 'Вошли',
      actionRequiredLabel: 'Нужна проверка',
      failedLabel: 'Ошибки',
      speedEngineLabel: 'Скорость',
      batchDurationLabel: 'Время',
    },
    liveBrowser: {
      windowTitle: 'LIVE BROWSER ACTIVITY',
      subtitle: 'Реальная сессия Playwright Chromium: потоковый экран, текущий URL и интерактивное управление.',
      selectAccount: 'Выберите аккаунт',
      noActiveSessions: 'Нет активной сессии браузера',
      noActiveDesc: 'Выберите аккаунт и нажмите «Старт», чтобы открыть реальную сессию emaktab.uz.',
      currentUrl: 'Текущий URL сайта',
      currentOperation: 'Текущая операция',
      start: 'Старт',
      pause: 'Пауза',
      resume: 'Продолжить',
      stop: 'Стоп',
      reload: 'Обновить',
      browseGradesBtn: 'Листать оценки',
      timelineTitle: 'Лента событий сессии',
      interactiveHelp: 'Нажмите прямо на экран браузера или отправьте текст для CAPTCHA / 2FA:',
      typeInputPlaceholder: 'Введите текст или символы CAPTCHA...',
      sendText: 'Отправить',
      sendWithEnter: 'Отправить + Enter',
      captchaBanner: 'eMaktab требует дополнительную проверку (CAPTCHA или 2FA). Завершите её в окне реального браузера ниже.',
      solveCaptchaBtn: 'Распознать код ИИ',
      frameWaiting: 'Ожидание кадра браузера...',
      batchStripTitle: 'Очередь аккаунтов (нажмите для просмотра экрана)',
      autoCaptchaOn: 'ИИ Авто-CAPTCHA: ВКЛ',
      autoCaptchaOff: 'ИИ Авто-CAPTCHA: ВЫКЛ',
      openAutomationSettings: 'Настройки',
    },
    ai: {
      assistantTitle: 'ИИ-ассистент Nexus',
      assistantSubtitle: 'Преобразует команды на естественном языке в прозрачный пошаговый план.',
      executionTitle: 'AI EXECUTION CENTER',
      executionSubtitle: 'План задач ИИ, статус шагов, длительность, подключение браузера и логи в реальном времени.',
      selectTargetAccount: 'Целевой аккаунт',
      sanitizedContextTitle: 'Изоляция секретов',
      sanitizedContextNote: 'В ИИ передаются только название аккаунта, статус и видимая структура страницы. Пароли, cookie и токены никогда не отправляются.',
      promptPlaceholder: 'Например: Подключись к выбранному аккаунту, открой дневник и покажи оценки...',
      generatePlanBtn: 'Создать план и выполнить',
      planningBusy: 'ИИ формирует план...',
      quickCommands: [
        'Подключись к выбранному аккаунту.',
        'Открой панель eMaktab.',
        'Покажи доступные оценки.',
        'Проверь расписание уроков.',
        'Покажи последние уведомления.',
      ],
      noGroqKeyNotice: 'Проверьте настройки ИИ в разделе «Настройки API».',
      goToApiSettings: 'Перейти в настройки API',
      taskPlan: 'План выполнения ИИ',
      currentTask: 'Текущая задача',
      completedSteps: 'Выполнено',
      pendingSteps: 'Ожидает',
      failedSteps: 'Ошибки',
      duration: 'Длительность',
      browserConnection: 'Связь с браузером',
      realtimeLogs: 'Журнал в реальном времени',
      completionReport: 'Отчет о выполнении',
      confirmationTitle: 'Требуется подтверждение',
      confirmationDesc: 'Этот план включает вход или изменение состояния аккаунта. Проверьте шаги и подтвердите запуск.',
      approveExecute: 'Подтвердить и выполнить',
      rejectCancel: 'Отменить',
      noRunsTitle: 'Запусков ИИ пока нет',
      noRunsDesc: 'Отправьте команду в ИИ-ассистенте, чтобы отслеживать выполнение здесь.',
    },
    history: {
      title: 'История действий и аудит',
      subtitle: 'Полный журнал авторизации, изменений хранилища, браузерных сессий и ИИ-запусков.',
      category: 'Категория',
      action: 'Действие',
      account: 'Аккаунт',
      details: 'Подробности',
      timestamp: 'Время',
      clearHistory: 'Очистить историю',
      categories: {
        all: 'Все события',
        auth: 'Вход',
        vault: 'Хранилище',
        browser: 'Браузер',
        ai: 'ИИ-задачи',
        security: 'Безопасность',
      },
    },
    apiSettings: {
      title: 'Настройки ИИ и API',
      subtitle: 'Встроенный ИИ работает автоматически без дополнительных ключей. По желанию можно подключить свой ключ Groq API.',
      groqKeyLabel: 'Ключ Groq API (необязательно)',
      groqKeyPlaceholder: 'Введите ключ gsk_... (необязательно)',
      savedKeyHint: 'Сохраненный ключ',
      saveApiKey: 'Сохранить ключ API',
      testConnection: 'Проверить подключение',
      apiStatus: 'Статус API',
      modelSelection: 'Выбор модели',
      serverStorageNote: 'Ключ хранится зашифрованным и используется только на сервере.',
      statusConnected: 'Подключено',
      statusUntested: 'Не проверено',
      statusError: 'Ошибка подключения',
      latencyLabel: 'Задержка',
      builtInActiveBadge: 'Встроенный ИИ активен — отдельный API-ключ не нужен',
      builtInActiveDesc: 'ИИ-ассистент работает сразу из коробки через встроенный серверный движок. Ключ Groq ниже нужен только по желанию.',
      optionalGroqTitle: 'Дополнительный провайдер Groq API',
    },
    securitySettings: {
      title: 'Настройки безопасности',
      subtitle: 'Смена мастер-пароля, тайм-аут сессии и контроль изоляции аккаунтов.',
      changePassphraseTitle: 'Сменить мастер-пароль хранилища',
      currentPassphrase: 'Текущий мастер-пароль',
      newPassphrase: 'Новый мастер-пароль',
      confirmNewPassphrase: 'Подтвердите новый пароль',
      updatePassphraseBtn: 'Обновить и перешифровать',
      sessionTimeoutTitle: 'Автоматическое завершение сессии',
      sessionTimeoutDesc: 'Автоматически блокирует хранилище и закрывает активные сессии браузера при бездействии.',
      minutesUnit: 'минут',
      isolationTitle: 'Активные меры защиты',
      isolationItems: [
        'Изолированный контекст Playwright BrowserContext для каждого аккаунта',
        'Шифрование AES-256-GCM с выводом ключа через scrypt',
        'Блокировка передачи паролей, cookie и токенов в Groq API',
        'Обязательное подтверждение изменений и аудит-логирование',
      ],
      vaultLockedBanner: 'Хранилище заблокировано',
    },
    automationSettings: {
      title: 'Про-автоматизация и ИИ-подтверждение',
      subtitle: 'Управление автоматическим чтением и отправкой кода CAPTCHA без запроса у пользователя.',
      activeStatus: 'Автоввод активен',
      manualStatus: 'Ручной режим',
      autoSolveTitle: 'Автоматически вводить код подтверждения без запроса',
      autoSolveDesc: 'Когда включено, ИИ сам считывает CAPTCHA eMaktab, заполняет поле и сразу отправляет вход.',
      autoRefreshTitle: 'Обновлять изображение CAPTCHA при повторе',
      autoRefreshDesc: 'При неудачной первой попытке автоматически обновляет картинку CAPTCHA перед следующим распознаванием.',
      autoBrowseTitle: 'Автоматически просматривать оценки после входа',
      autoBrowseDesc: 'Сразу после успешного входа открывает ленту и дневник с оценками.',
      maxAttemptsTitle: 'Глубина попыток ИИ',
      maxAttemptsDesc: 'Максимальное число автоматических попыток распознавания CAPTCHA за один вход.',
      attemptsUnit: 'попыток',
      saveBtn: 'Сохранить автоматизацию',
      savedToast: 'Настройки автоматизации сохранены',
      shortcutBtn: 'Настроить авто-CAPTCHA',
      speedTitle: 'Движок скорости (1x — 5x Турбо)',
      speedDesc: 'Управляет числом параллельных контекстов и сжатием задержек. На 5x одновременно подключается до 5 аккаунтов.',
      speedLevels: ['1x Обычный', '2x Быстрый', '3x Про', '4x Ультра', '5x Турбо'],
      parallelWorkersLabel: '{n} параллельных потока',
    },
  },
};
