// ─────────────────────────────────────────────────────────────────────────────
// i18n.mjs — translations and locale-aware formatting.
//
// The app ships English, French and Arabic. Dictionaries are flat dotted keys
// so a missing translation is a visible, greppable gap rather than a silent
// fallback. Formatting (numbers, dates, relative time, plurals) goes through
// `Intl`, which is available in Node and every supported browser.
// ─────────────────────────────────────────────────────────────────────────────

export const LOCALES = [
  { id: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr', flag: '🇬🇧' },
  { id: 'fr', label: 'French', nativeLabel: 'Français', dir: 'ltr', flag: '🇫🇷' },
  { id: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl', flag: '🇲🇦' },
];

export const DEFAULT_LOCALE = 'en';
export const LOCALE_IDS = LOCALES.map((locale) => locale.id);
export const LOCALE_BY_ID = Object.fromEntries(LOCALES.map((locale) => [locale.id, locale]));

const en = {
  'app.name': 'SparkPad',
  'app.tagline': 'Collaborative technical interviews, live.',

  'nav.home': 'Home',
  'nav.dashboard': 'Dashboard',
  'nav.problems': 'Problems',
  'nav.templates': 'Templates',
  'nav.schedule': 'Schedule',
  'nav.analytics': 'Analytics',
  'nav.snippets': 'Snippets',
  'nav.playground': 'Playground',
  'nav.settings': 'Settings',
  'nav.admin': 'Admin',
  'nav.docs': 'Docs',
  'nav.speech': 'Speech',
  'nav.notifications': 'Notifications',
  'nav.signIn': 'Sign in',
  'nav.signUp': 'Sign up',
  'nav.signOut': 'Sign out',
  'nav.menu': 'Menu',

  'common.save': 'Save',
  'common.saving': 'Saving…',
  'common.saved': 'Saved',
  'common.cancel': 'Cancel',
  'common.delete': 'Delete',
  'common.edit': 'Edit',
  'common.create': 'Create',
  'common.search': 'Search',
  'common.filter': 'Filter',
  'common.clear': 'Clear',
  'common.loading': 'Loading…',
  'common.error': 'Something went wrong',
  'common.retry': 'Retry',
  'common.copy': 'Copy',
  'common.copied': 'Copied',
  'common.close': 'Close',
  'common.back': 'Back',
  'common.next': 'Next',
  'common.previous': 'Previous',
  'common.confirm': 'Confirm',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.none': 'None',
  'common.all': 'All',
  'common.actions': 'Actions',
  'common.status': 'Status',
  'common.name': 'Name',
  'common.title': 'Title',
  'common.description': 'Description',
  'common.language': 'Language',
  'common.duration': 'Duration',
  'common.date': 'Date',
  'common.time': 'Time',
  'common.today': 'Today',
  'common.yesterday': 'Yesterday',
  'common.empty': 'Nothing here yet',
  'common.required': 'Required',
  'common.optional': 'optional',
  'common.export': 'Export',
  'common.import': 'Import',
  'common.refresh': 'Refresh',
  'common.apply': 'Apply',
  'common.reset': 'Reset',
  'common.open': 'Open',
  'common.more': 'More',
  'common.less': 'Less',
  'common.total': 'Total',
  'common.average': 'Average',
  'common.details': 'Details',
  'common.summary': 'Summary',

  'dashboard.title': 'Dashboard',
  'dashboard.welcome': 'Welcome back, {name}',
  'dashboard.createRoom': 'New interview room',
  'dashboard.joinRoom': 'Join an interview',
  'dashboard.history': 'Past interviews',
  'dashboard.roomTitle': 'Session title',
  'dashboard.primaryLanguage': 'Primary language',
  'dashboard.durationMinutes': 'Duration (minutes)',
  'dashboard.startFromProblem': 'Start from a problem',
  'dashboard.blankWorkspace': 'Blank workspace',
  'dashboard.createButton': 'Create interview room',
  'dashboard.creating': 'Provisioning room…',
  'dashboard.joinButton': 'Enter workspace',
  'dashboard.joining': 'Joining…',
  'dashboard.roomCode': 'Room code',
  'dashboard.displayName': 'Display name',
  'dashboard.noSessions': 'No sessions yet',
  'dashboard.problemBank': 'Problem bank',
  'dashboard.localMode': 'local mode',
  'dashboard.connected': 'supabase connected',

  'room.interviewer': 'Interviewer',
  'room.candidate': 'Candidate',
  'room.leave': 'Leave',
  'room.endInterview': 'End interview',
  'room.lock': 'Lock room',
  'room.unlock': 'Unlock room',
  'room.run': 'Run',
  'room.running': 'Running…',
  'room.stop': 'Stop',
  'room.terminal': 'Terminal',
  'room.files': 'Files',
  'room.chat': 'Chat',
  'room.whiteboard': 'Whiteboard',
  'room.timer': 'Timer',
  'room.rubric': 'Rubric',
  'room.problem': 'Problem',
  'room.hints': 'Hints',
  'room.scratchpad': 'Scratchpad',
  'room.participants': 'Participants',
  'room.share': 'Share',
  'room.notes': 'Notes',
  'room.tests': 'Tests',
  'room.complexity': 'Complexity',
  'room.reactions': 'Reactions',
  'room.polls': 'Polls',
  'room.connected': 'Connected',
  'room.reconnecting': 'Reconnecting…',
  'room.offline': 'Offline',

  'problems.title': 'Problem bank',
  'problems.difficulty': 'Difficulty',
  'problems.easy': 'Easy',
  'problems.medium': 'Medium',
  'problems.hard': 'Hard',
  'problems.tags': 'Tags',
  'problems.constraints': 'Constraints',
  'problems.examples': 'Examples',
  'problems.solve': 'Solve',
  'problems.bookmark': 'Bookmark',
  'problems.bookmarked': 'Bookmarked',
  'problems.solutions': 'Solutions',
  'problems.submissions': 'Submissions',
  'problems.acceptance': 'Acceptance',
  'problems.companies': 'Companies',
  'problems.estimatedMinutes': 'Estimated time',
  'problems.searchPlaceholder': 'Search problems, tags, companies…',
  'problems.noResults': 'No problems match those filters',
  'problems.testCases': 'Test cases',
  'problems.runTests': 'Run tests',
  'problems.passed': 'Passed',
  'problems.failed': 'Failed',
  'problems.timeLimit': 'Time limit',

  'templates.title': 'Interview templates',
  'templates.use': 'Use template',
  'templates.sections': 'Sections',
  'templates.minutes': 'minutes',
  'templates.level': 'Level',
  'templates.preview': 'Preview',
  'templates.customize': 'Customize',
  'templates.suggested': 'Suggested for you',
  'templates.duration': '{minutes} min',

  'schedule.title': 'Schedule',
  'schedule.upcoming': 'Upcoming',
  'schedule.scheduled': 'Scheduled',
  'schedule.new': 'Schedule interview',
  'schedule.reschedule': 'Reschedule',
  'schedule.cancel': 'Cancel interview',
  'schedule.reminder': 'Reminder',
  'schedule.timezone': 'Timezone',
  'schedule.candidate': 'Candidate',
  'schedule.interviewer': 'Interviewer',
  'schedule.noUpcoming': 'Nothing scheduled',
  'schedule.conflict': 'Conflicts with another interview',

  'analytics.title': 'Analytics',
  'analytics.overview': 'Overview',
  'analytics.sessions': 'Sessions',
  'analytics.avgScore': 'Average score',
  'analytics.passRate': 'Pass rate',
  'analytics.scoreDistribution': 'Score distribution',
  'analytics.calibration': 'Interviewer calibration',
  'analytics.trends': 'Trends',
  'analytics.noData': 'No data for this period',
  'analytics.last7': 'Last 7 days',
  'analytics.last30': 'Last 30 days',
  'analytics.last90': 'Last 90 days',

  'snippets.title': 'Snippets',
  'snippets.new': 'New snippet',
  'snippets.insert': 'Insert',
  'snippets.mySnippets': 'My snippets',
  'snippets.library': 'Library',
  'snippets.complexity': 'Complexity',

  'settings.title': 'Settings',
  'settings.profile': 'Profile',
  'settings.appearance': 'Appearance',
  'settings.editor': 'Editor',
  'settings.notifications': 'Notifications',
  'settings.security': 'Security',
  'settings.apiKeys': 'API keys',
  'settings.team': 'Team',
  'settings.theme': 'Theme',
  'settings.reduceMotion': 'Reduce motion',
  'settings.fontSize': 'Font size',
  'settings.keybindings': 'Keybindings',
  'settings.language': 'Interface language',
  'settings.density': 'Density',

  'notifications.title': 'Notifications',
  'notifications.markAllRead': 'Mark all as read',
  'notifications.empty': 'You are all caught up',
  'notifications.unread': '{count} unread',

  'auth.email': 'Email',
  'auth.password': 'Password',
  'auth.fullName': 'Full name',
  'auth.role': 'I am joining as',
  'auth.forgotPassword': 'Forgot password?',
  'auth.createAccount': 'Create account',
  'auth.welcomeBack': 'Welcome back',

  'errors.notFound': 'Not found',
  'errors.unauthorized': 'You do not have access to that',
  'errors.rateLimited': 'Too many requests — slow down',
  'errors.network': 'Network error — check your connection',
  'errors.validation': 'Please fix the highlighted fields',
  'errors.server': 'Server error — try again in a moment',

  'time.justNow': 'just now',
  'time.minutesAgo.one': '{count} minute ago',
  'time.minutesAgo.other': '{count} minutes ago',
  'time.hoursAgo.one': '{count} hour ago',
  'time.hoursAgo.other': '{count} hours ago',
  'time.daysAgo.one': '{count} day ago',
  'time.daysAgo.other': '{count} days ago',
  'time.inMinutes.one': 'in {count} minute',
  'time.inMinutes.other': 'in {count} minutes',
  'time.inHours.one': 'in {count} hour',
  'time.inHours.other': 'in {count} hours',
  'time.inDays.one': 'in {count} day',
  'time.inDays.other': 'in {count} days',

  'a11y.openMenu': 'Open menu',
  'a11y.closeMenu': 'Close menu',
  'a11y.toggleTheme': 'Toggle theme',
  'a11y.loading': 'Loading',
  'a11y.dismiss': 'Dismiss',
};

const fr = {
  'app.name': 'SparkPad',
  'app.tagline': 'Entretiens techniques collaboratifs, en direct.',

  'nav.home': 'Accueil',
  'nav.dashboard': 'Tableau de bord',
  'nav.problems': 'Problèmes',
  'nav.templates': 'Modèles',
  'nav.schedule': 'Planning',
  'nav.analytics': 'Analytique',
  'nav.snippets': 'Extraits',
  'nav.playground': 'Bac à sable',
  'nav.settings': 'Paramètres',
  'nav.admin': 'Admin',
  'nav.docs': 'Docs',
  'nav.speech': 'Voix',
  'nav.notifications': 'Notifications',
  'nav.signIn': 'Connexion',
  'nav.signUp': 'Inscription',
  'nav.signOut': 'Déconnexion',
  'nav.menu': 'Menu',

  'common.save': 'Enregistrer',
  'common.saving': 'Enregistrement…',
  'common.saved': 'Enregistré',
  'common.cancel': 'Annuler',
  'common.delete': 'Supprimer',
  'common.edit': 'Modifier',
  'common.create': 'Créer',
  'common.search': 'Rechercher',
  'common.filter': 'Filtrer',
  'common.clear': 'Effacer',
  'common.loading': 'Chargement…',
  'common.error': 'Une erreur est survenue',
  'common.retry': 'Réessayer',
  'common.copy': 'Copier',
  'common.copied': 'Copié',
  'common.close': 'Fermer',
  'common.back': 'Retour',
  'common.next': 'Suivant',
  'common.previous': 'Précédent',
  'common.confirm': 'Confirmer',
  'common.yes': 'Oui',
  'common.no': 'Non',
  'common.none': 'Aucun',
  'common.all': 'Tous',
  'common.actions': 'Actions',
  'common.status': 'Statut',
  'common.name': 'Nom',
  'common.title': 'Titre',
  'common.description': 'Description',
  'common.language': 'Langage',
  'common.duration': 'Durée',
  'common.date': 'Date',
  'common.time': 'Heure',
  'common.today': "Aujourd'hui",
  'common.yesterday': 'Hier',
  'common.empty': 'Rien pour le moment',
  'common.required': 'Obligatoire',
  'common.optional': 'facultatif',
  'common.export': 'Exporter',
  'common.import': 'Importer',
  'common.refresh': 'Actualiser',
  'common.apply': 'Appliquer',
  'common.reset': 'Réinitialiser',
  'common.open': 'Ouvrir',
  'common.more': 'Plus',
  'common.less': 'Moins',
  'common.total': 'Total',
  'common.average': 'Moyenne',
  'common.details': 'Détails',
  'common.summary': 'Résumé',

  'dashboard.title': 'Tableau de bord',
  'dashboard.welcome': 'Bon retour, {name}',
  'dashboard.createRoom': "Nouvelle salle d'entretien",
  'dashboard.joinRoom': 'Rejoindre un entretien',
  'dashboard.history': 'Entretiens passés',
  'dashboard.roomTitle': 'Titre de la session',
  'dashboard.primaryLanguage': 'Langage principal',
  'dashboard.durationMinutes': 'Durée (minutes)',
  'dashboard.startFromProblem': 'Partir d’un problème',
  'dashboard.blankWorkspace': 'Espace vide',
  'dashboard.createButton': "Créer la salle d'entretien",
  'dashboard.creating': 'Création de la salle…',
  'dashboard.joinButton': "Entrer dans l'espace",
  'dashboard.joining': 'Connexion…',
  'dashboard.roomCode': 'Code de la salle',
  'dashboard.displayName': 'Nom affiché',
  'dashboard.noSessions': 'Aucune session pour le moment',
  'dashboard.problemBank': 'Banque de problèmes',
  'dashboard.localMode': 'mode local',
  'dashboard.connected': 'supabase connecté',

  'room.interviewer': 'Recruteur',
  'room.candidate': 'Candidat',
  'room.leave': 'Quitter',
  'room.endInterview': "Terminer l'entretien",
  'room.lock': 'Verrouiller la salle',
  'room.unlock': 'Déverrouiller la salle',
  'room.run': 'Exécuter',
  'room.running': 'Exécution…',
  'room.stop': 'Arrêter',
  'room.terminal': 'Terminal',
  'room.files': 'Fichiers',
  'room.chat': 'Discussion',
  'room.whiteboard': 'Tableau blanc',
  'room.timer': 'Minuteur',
  'room.rubric': 'Grille',
  'room.problem': 'Problème',
  'room.hints': 'Indices',
  'room.scratchpad': 'Brouillon',
  'room.participants': 'Participants',
  'room.share': 'Partager',
  'room.notes': 'Notes',
  'room.tests': 'Tests',
  'room.complexity': 'Complexité',
  'room.reactions': 'Réactions',
  'room.polls': 'Sondages',
  'room.connected': 'Connecté',
  'room.reconnecting': 'Reconnexion…',
  'room.offline': 'Hors ligne',

  'problems.title': 'Banque de problèmes',
  'problems.difficulty': 'Difficulté',
  'problems.easy': 'Facile',
  'problems.medium': 'Moyen',
  'problems.hard': 'Difficile',
  'problems.tags': 'Thèmes',
  'problems.constraints': 'Contraintes',
  'problems.examples': 'Exemples',
  'problems.solve': 'Résoudre',
  'problems.bookmark': 'Mettre en favori',
  'problems.bookmarked': 'En favori',
  'problems.solutions': 'Solutions',
  'problems.submissions': 'Soumissions',
  'problems.acceptance': 'Réussite',
  'problems.companies': 'Entreprises',
  'problems.estimatedMinutes': 'Temps estimé',
  'problems.searchPlaceholder': 'Rechercher problèmes, thèmes, entreprises…',
  'problems.noResults': 'Aucun problème ne correspond à ces filtres',
  'problems.testCases': 'Cas de test',
  'problems.runTests': 'Lancer les tests',
  'problems.passed': 'Réussi',
  'problems.failed': 'Échoué',
  'problems.timeLimit': 'Limite de temps',

  'templates.title': "Modèles d'entretien",
  'templates.use': 'Utiliser ce modèle',
  'templates.sections': 'Sections',
  'templates.minutes': 'minutes',
  'templates.level': 'Niveau',
  'templates.preview': 'Aperçu',
  'templates.customize': 'Personnaliser',
  'templates.suggested': 'Suggérés pour vous',
  'templates.duration': '{minutes} min',

  'schedule.title': 'Planning',
  'schedule.upcoming': 'À venir',
  'schedule.scheduled': 'Planifié',
  'schedule.new': 'Planifier un entretien',
  'schedule.reschedule': 'Reprogrammer',
  'schedule.cancel': 'Annuler l’entretien',
  'schedule.reminder': 'Rappel',
  'schedule.timezone': 'Fuseau horaire',
  'schedule.candidate': 'Candidat',
  'schedule.interviewer': 'Recruteur',
  'schedule.noUpcoming': 'Rien de planifié',
  'schedule.conflict': 'Chevauche un autre entretien',

  'analytics.title': 'Analytique',
  'analytics.overview': 'Vue d’ensemble',
  'analytics.sessions': 'Sessions',
  'analytics.avgScore': 'Score moyen',
  'analytics.passRate': 'Taux de réussite',
  'analytics.scoreDistribution': 'Distribution des scores',
  'analytics.calibration': 'Calibration des recruteurs',
  'analytics.trends': 'Tendances',
  'analytics.noData': 'Aucune donnée sur cette période',
  'analytics.last7': '7 derniers jours',
  'analytics.last30': '30 derniers jours',
  'analytics.last90': '90 derniers jours',

  'snippets.title': 'Extraits',
  'snippets.new': 'Nouvel extrait',
  'snippets.insert': 'Insérer',
  'snippets.mySnippets': 'Mes extraits',
  'snippets.library': 'Bibliothèque',
  'snippets.complexity': 'Complexité',

  'settings.title': 'Paramètres',
  'settings.profile': 'Profil',
  'settings.appearance': 'Apparence',
  'settings.editor': 'Éditeur',
  'settings.notifications': 'Notifications',
  'settings.security': 'Sécurité',
  'settings.apiKeys': 'Clés API',
  'settings.team': 'Équipe',
  'settings.theme': 'Thème',
  'settings.reduceMotion': 'Réduire les animations',
  'settings.fontSize': 'Taille de police',
  'settings.keybindings': 'Raccourcis',
  'settings.language': "Langue de l'interface",
  'settings.density': 'Densité',

  'notifications.title': 'Notifications',
  'notifications.markAllRead': 'Tout marquer comme lu',
  'notifications.empty': 'Vous êtes à jour',
  'notifications.unread': '{count} non lues',

  'auth.email': 'E-mail',
  'auth.password': 'Mot de passe',
  'auth.fullName': 'Nom complet',
  'auth.role': 'Je rejoins en tant que',
  'auth.forgotPassword': 'Mot de passe oublié ?',
  'auth.createAccount': 'Créer un compte',
  'auth.welcomeBack': 'Bon retour',

  'errors.notFound': 'Introuvable',
  'errors.unauthorized': "Vous n'avez pas accès à cela",
  'errors.rateLimited': 'Trop de requêtes — ralentissez',
  'errors.network': 'Erreur réseau — vérifiez votre connexion',
  'errors.validation': 'Veuillez corriger les champs signalés',
  'errors.server': 'Erreur serveur — réessayez dans un instant',

  'time.justNow': "à l'instant",
  'time.minutesAgo.one': 'il y a {count} minute',
  'time.minutesAgo.other': 'il y a {count} minutes',
  'time.hoursAgo.one': 'il y a {count} heure',
  'time.hoursAgo.other': 'il y a {count} heures',
  'time.daysAgo.one': 'il y a {count} jour',
  'time.daysAgo.other': 'il y a {count} jours',
  'time.inMinutes.one': 'dans {count} minute',
  'time.inMinutes.other': 'dans {count} minutes',
  'time.inHours.one': 'dans {count} heure',
  'time.inHours.other': 'dans {count} heures',
  'time.inDays.one': 'dans {count} jour',
  'time.inDays.other': 'dans {count} jours',

  'a11y.openMenu': 'Ouvrir le menu',
  'a11y.closeMenu': 'Fermer le menu',
  'a11y.toggleTheme': 'Changer de thème',
  'a11y.loading': 'Chargement',
  'a11y.dismiss': 'Fermer',
};

const ar = {
  'app.name': 'SparkPad',
  'app.tagline': 'مقابلات تقنية تعاونية مباشرة.',

  'nav.home': 'الرئيسية',
  'nav.dashboard': 'لوحة التحكم',
  'nav.problems': 'المسائل',
  'nav.templates': 'القوالب',
  'nav.schedule': 'الجدولة',
  'nav.analytics': 'التحليلات',
  'nav.snippets': 'المقتطفات',
  'nav.playground': 'بيئة التجربة',
  'nav.settings': 'الإعدادات',
  'nav.admin': 'الإدارة',
  'nav.docs': 'الوثائق',
  'nav.speech': 'الصوت',
  'nav.notifications': 'الإشعارات',
  'nav.signIn': 'تسجيل الدخول',
  'nav.signUp': 'إنشاء حساب',
  'nav.signOut': 'تسجيل الخروج',
  'nav.menu': 'القائمة',

  'common.save': 'حفظ',
  'common.saving': 'جارٍ الحفظ…',
  'common.saved': 'تم الحفظ',
  'common.cancel': 'إلغاء',
  'common.delete': 'حذف',
  'common.edit': 'تعديل',
  'common.create': 'إنشاء',
  'common.search': 'بحث',
  'common.filter': 'تصفية',
  'common.clear': 'مسح',
  'common.loading': 'جارٍ التحميل…',
  'common.error': 'حدث خطأ ما',
  'common.retry': 'إعادة المحاولة',
  'common.copy': 'نسخ',
  'common.copied': 'تم النسخ',
  'common.close': 'إغلاق',
  'common.back': 'رجوع',
  'common.next': 'التالي',
  'common.previous': 'السابق',
  'common.confirm': 'تأكيد',
  'common.yes': 'نعم',
  'common.no': 'لا',
  'common.none': 'لا شيء',
  'common.all': 'الكل',
  'common.actions': 'الإجراءات',
  'common.status': 'الحالة',
  'common.name': 'الاسم',
  'common.title': 'العنوان',
  'common.description': 'الوصف',
  'common.language': 'اللغة',
  'common.duration': 'المدة',
  'common.date': 'التاريخ',
  'common.time': 'الوقت',
  'common.today': 'اليوم',
  'common.yesterday': 'أمس',
  'common.empty': 'لا يوجد شيء بعد',
  'common.required': 'مطلوب',
  'common.optional': 'اختياري',
  'common.export': 'تصدير',
  'common.import': 'استيراد',
  'common.refresh': 'تحديث',
  'common.apply': 'تطبيق',
  'common.reset': 'إعادة تعيين',
  'common.open': 'فتح',
  'common.more': 'المزيد',
  'common.less': 'أقل',
  'common.total': 'الإجمالي',
  'common.average': 'المتوسط',
  'common.details': 'التفاصيل',
  'common.summary': 'الملخص',

  'dashboard.title': 'لوحة التحكم',
  'dashboard.welcome': 'مرحبًا بعودتك، {name}',
  'dashboard.createRoom': 'غرفة مقابلة جديدة',
  'dashboard.joinRoom': 'الانضمام إلى مقابلة',
  'dashboard.history': 'المقابلات السابقة',
  'dashboard.roomTitle': 'عنوان الجلسة',
  'dashboard.primaryLanguage': 'اللغة الأساسية',
  'dashboard.durationMinutes': 'المدة (دقائق)',
  'dashboard.startFromProblem': 'ابدأ من مسألة',
  'dashboard.blankWorkspace': 'مساحة فارغة',
  'dashboard.createButton': 'إنشاء غرفة المقابلة',
  'dashboard.creating': 'جارٍ تجهيز الغرفة…',
  'dashboard.joinButton': 'الدخول إلى مساحة العمل',
  'dashboard.joining': 'جارٍ الانضمام…',
  'dashboard.roomCode': 'رمز الغرفة',
  'dashboard.displayName': 'الاسم المعروض',
  'dashboard.noSessions': 'لا توجد جلسات بعد',
  'dashboard.problemBank': 'بنك المسائل',
  'dashboard.localMode': 'الوضع المحلي',
  'dashboard.connected': 'متصل بـ supabase',

  'room.interviewer': 'المُحاور',
  'room.candidate': 'المرشح',
  'room.leave': 'مغادرة',
  'room.endInterview': 'إنهاء المقابلة',
  'room.lock': 'قفل الغرفة',
  'room.unlock': 'فتح الغرفة',
  'room.run': 'تشغيل',
  'room.running': 'جارٍ التشغيل…',
  'room.stop': 'إيقاف',
  'room.terminal': 'الطرفية',
  'room.files': 'الملفات',
  'room.chat': 'المحادثة',
  'room.whiteboard': 'السبورة',
  'room.timer': 'المؤقت',
  'room.rubric': 'سلم التقييم',
  'room.problem': 'المسألة',
  'room.hints': 'تلميحات',
  'room.scratchpad': 'مسودة',
  'room.participants': 'المشاركون',
  'room.share': 'مشاركة',
  'room.notes': 'ملاحظات',
  'room.tests': 'الاختبارات',
  'room.complexity': 'التعقيد',
  'room.reactions': 'التفاعلات',
  'room.polls': 'استطلاعات',
  'room.connected': 'متصل',
  'room.reconnecting': 'جارٍ إعادة الاتصال…',
  'room.offline': 'غير متصل',

  'problems.title': 'بنك المسائل',
  'problems.difficulty': 'الصعوبة',
  'problems.easy': 'سهلة',
  'problems.medium': 'متوسطة',
  'problems.hard': 'صعبة',
  'problems.tags': 'المواضيع',
  'problems.constraints': 'القيود',
  'problems.examples': 'أمثلة',
  'problems.solve': 'حل',
  'problems.bookmark': 'إضافة إلى المفضلة',
  'problems.bookmarked': 'في المفضلة',
  'problems.solutions': 'الحلول',
  'problems.submissions': 'المحاولات',
  'problems.acceptance': 'نسبة القبول',
  'problems.companies': 'الشركات',
  'problems.estimatedMinutes': 'الوقت المقدر',
  'problems.searchPlaceholder': 'ابحث في المسائل والمواضيع والشركات…',
  'problems.noResults': 'لا توجد مسائل تطابق هذه المعايير',
  'problems.testCases': 'حالات الاختبار',
  'problems.runTests': 'تشغيل الاختبارات',
  'problems.passed': 'نجح',
  'problems.failed': 'فشل',
  'problems.timeLimit': 'الحد الزمني',

  'templates.title': 'قوالب المقابلة',
  'templates.use': 'استخدام القالب',
  'templates.sections': 'الأقسام',
  'templates.minutes': 'دقيقة',
  'templates.level': 'المستوى',
  'templates.preview': 'معاينة',
  'templates.customize': 'تخصيص',
  'templates.suggested': 'مقترح لك',
  'templates.duration': '{minutes} دقيقة',

  'schedule.title': 'الجدولة',
  'schedule.upcoming': 'القادمة',
  'schedule.scheduled': 'مجدولة',
  'schedule.new': 'جدولة مقابلة',
  'schedule.reschedule': 'إعادة الجدولة',
  'schedule.cancel': 'إلغاء المقابلة',
  'schedule.reminder': 'تذكير',
  'schedule.timezone': 'المنطقة الزمنية',
  'schedule.candidate': 'المرشح',
  'schedule.interviewer': 'المُحاور',
  'schedule.noUpcoming': 'لا توجد مقابلات مجدولة',
  'schedule.conflict': 'تتداخل مع مقابلة أخرى',

  'analytics.title': 'التحليلات',
  'analytics.overview': 'نظرة عامة',
  'analytics.sessions': 'الجلسات',
  'analytics.avgScore': 'متوسط الدرجات',
  'analytics.passRate': 'معدل النجاح',
  'analytics.scoreDistribution': 'توزيع الدرجات',
  'analytics.calibration': 'معايرة المُحاورين',
  'analytics.trends': 'الاتجاهات',
  'analytics.noData': 'لا توجد بيانات لهذه الفترة',
  'analytics.last7': 'آخر 7 أيام',
  'analytics.last30': 'آخر 30 يومًا',
  'analytics.last90': 'آخر 90 يومًا',

  'snippets.title': 'المقتطفات',
  'snippets.new': 'مقتطف جديد',
  'snippets.insert': 'إدراج',
  'snippets.mySnippets': 'مقتطفاتي',
  'snippets.library': 'المكتبة',
  'snippets.complexity': 'التعقيد',

  'settings.title': 'الإعدادات',
  'settings.profile': 'الملف الشخصي',
  'settings.appearance': 'المظهر',
  'settings.editor': 'المحرر',
  'settings.notifications': 'الإشعارات',
  'settings.security': 'الأمان',
  'settings.apiKeys': 'مفاتيح API',
  'settings.team': 'الفريق',
  'settings.theme': 'السمة',
  'settings.reduceMotion': 'تقليل الحركة',
  'settings.fontSize': 'حجم الخط',
  'settings.keybindings': 'اختصارات لوحة المفاتيح',
  'settings.language': 'لغة الواجهة',
  'settings.density': 'الكثافة',

  'notifications.title': 'الإشعارات',
  'notifications.markAllRead': 'تحديد الكل كمقروء',
  'notifications.empty': 'لا توجد إشعارات جديدة',
  'notifications.unread': '{count} غير مقروءة',

  'auth.email': 'البريد الإلكتروني',
  'auth.password': 'كلمة المرور',
  'auth.fullName': 'الاسم الكامل',
  'auth.role': 'أنضم بصفة',
  'auth.forgotPassword': 'هل نسيت كلمة المرور؟',
  'auth.createAccount': 'إنشاء حساب',
  'auth.welcomeBack': 'مرحبًا بعودتك',

  'errors.notFound': 'غير موجود',
  'errors.unauthorized': 'ليس لديك صلاحية الوصول',
  'errors.rateLimited': 'طلبات كثيرة جدًا — تمهّل',
  'errors.network': 'خطأ في الشبكة — تحقق من اتصالك',
  'errors.validation': 'يرجى تصحيح الحقول المحددة',
  'errors.server': 'خطأ في الخادم — حاول بعد قليل',

  'time.justNow': 'الآن',
  'time.minutesAgo.one': 'منذ دقيقة واحدة',
  'time.minutesAgo.other': 'منذ {count} دقائق',
  'time.hoursAgo.one': 'منذ ساعة واحدة',
  'time.hoursAgo.other': 'منذ {count} ساعات',
  'time.daysAgo.one': 'منذ يوم واحد',
  'time.daysAgo.other': 'منذ {count} أيام',
  'time.inMinutes.one': 'خلال دقيقة واحدة',
  'time.inMinutes.other': 'خلال {count} دقائق',
  'time.inHours.one': 'خلال ساعة واحدة',
  'time.inHours.other': 'خلال {count} ساعات',
  'time.inDays.one': 'خلال يوم واحد',
  'time.inDays.other': 'خلال {count} أيام',

  'a11y.openMenu': 'فتح القائمة',
  'a11y.closeMenu': 'إغلاق القائمة',
  'a11y.toggleTheme': 'تبديل السمة',
  'a11y.loading': 'جارٍ التحميل',
  'a11y.dismiss': 'إغلاق',
};

export const DICTIONARIES = { en, fr, ar };

/** Normalise anything that claims to be a locale ("fr-CA", "FR", "ar-MA"). */
export function normalizeLocale(value) {
  if (!value) return DEFAULT_LOCALE;
  const base = String(value).toLowerCase().split(/[-_]/)[0];
  return DICTIONARIES[base] ? base : DEFAULT_LOCALE;
}

/** Pick the best supported locale from an Accept-Language header. */
export function detectLocale(acceptLanguage = '') {
  const candidates = String(acceptLanguage)
    .split(',')
    .map((part) => {
      const [tag, q] = part.trim().split(';q=');
      return { tag: tag.trim(), q: q ? Number(q) : 1 };
    })
    .filter((entry) => entry.tag)
    .sort((a, b) => b.q - a.q);
  for (const candidate of candidates) {
    const base = candidate.tag.toLowerCase().split(/[-_]/)[0];
    if (DICTIONARIES[base]) return base;
  }
  return DEFAULT_LOCALE;
}

export function isRtl(locale) {
  return LOCALE_BY_ID[normalizeLocale(locale)]?.dir === 'rtl';
}

function interpolate(template, params) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in params ? String(params[key]) : match));
}

const pluralRulesCache = new Map();
function pluralCategory(locale, count) {
  if (!pluralRulesCache.has(locale)) pluralRulesCache.set(locale, new Intl.PluralRules(locale));
  return pluralRulesCache.get(locale).select(count);
}

/**
 * Build a translator for a locale.
 *
 *   const t = createTranslator('fr');
 *   t('dashboard.welcome', { name: 'Ada' });   // "Bon retour, Ada"
 *   t('time.minutesAgo', { count: 3 });        // "il y a 3 minutes"
 *
 * Missing keys fall back to English, then to the key itself, and `t.missing`
 * collects what was missing so a test can assert full coverage.
 */
export function createTranslator(locale = DEFAULT_LOCALE, { fallback = DEFAULT_LOCALE, onMissing } = {}) {
  const id = normalizeLocale(locale);
  const primary = DICTIONARIES[id] || {};
  const secondary = DICTIONARIES[normalizeLocale(fallback)] || {};
  const missing = new Set();

  const fallbackId = normalizeLocale(fallback);

  /**
   * Look a key up in one dictionary, honouring plural suffixes: the exact
   * category first (`key.few` for Arabic), then `key.other`, then the bare key.
   */
  const lookup = (dictionary, key, category) => {
    if (dictionary[key] !== undefined) return dictionary[key];
    if (!category) return undefined;
    if (dictionary[`${key}.${category}`] !== undefined) return dictionary[`${key}.${category}`];
    return dictionary[`${key}.other`];
  };

  const translate = (key, params) => {
    const counted = Boolean(params) && typeof params.count === 'number';
    const category = counted ? pluralCategory(id, params.count) : null;
    let entry = lookup(primary, key, category);
    if (entry === undefined) {
      entry = lookup(secondary, key, counted ? pluralCategory(fallbackId, params.count) : null);
    }
    if (entry === undefined) {
      missing.add(key);
      if (onMissing) onMissing(key, id);
      return interpolate(key, params);
    }
    return interpolate(entry, params);
  };

  translate.locale = id;
  translate.dir = LOCALE_BY_ID[id].dir;
  translate.missing = missing;
  translate.has = (key) =>
    [primary, secondary].some((dictionary) =>
      dictionary[key] !== undefined || dictionary[`${key}.one`] !== undefined || dictionary[`${key}.other`] !== undefined,
    );

  translate.number = (value, options) => new Intl.NumberFormat(id, options).format(value);
  translate.percent = (value, digits = 0) =>
    new Intl.NumberFormat(id, { style: 'percent', maximumFractionDigits: digits }).format(value);
  translate.date = (value, options = { dateStyle: 'medium' }) =>
    new Intl.DateTimeFormat(id, options).format(value instanceof Date ? value : new Date(value));
  translate.time = (value, options = { timeStyle: 'short' }) =>
    new Intl.DateTimeFormat(id, options).format(value instanceof Date ? value : new Date(value));
  translate.dateTime = (value) =>
    new Intl.DateTimeFormat(id, { dateStyle: 'medium', timeStyle: 'short' }).format(
      value instanceof Date ? value : new Date(value),
    );

  /** "il y a 3 minutes" / "dans 2 heures" using the relative-time keys. */
  translate.relative = (value, now = Date.now()) => {
    const target = value instanceof Date ? value.getTime() : Number(value);
    const deltaSeconds = Math.round((target - now) / 1000);
    const abs = Math.abs(deltaSeconds);
    if (abs < 45) return translate('time.justNow');
    const future = deltaSeconds > 0;
    const relative = (futureKey, pastKey, count) => translate(future ? futureKey : pastKey, { count, future });
    if (abs < 3600) return relative('time.inMinutes', 'time.minutesAgo', Math.round(abs / 60));
    if (abs < 86_400) return relative('time.inHours', 'time.hoursAgo', Math.round(abs / 3600));
    if (abs < 2_592_000) return relative('time.inDays', 'time.daysAgo', Math.round(abs / 86_400));
    return translate.date(target);
  };

  return translate;
}

/** Keys present in English but missing from another locale. */
export function missingKeys(locale) {
  const id = normalizeLocale(locale);
  const reference = DICTIONARIES[DEFAULT_LOCALE];
  const target = DICTIONARIES[id] || {};
  return Object.keys(reference).filter((key) => target[key] === undefined);
}

/** Keys present in a locale but not in English (stale or renamed). */
export function extraKeys(locale) {
  const id = normalizeLocale(locale);
  const reference = DICTIONARIES[DEFAULT_LOCALE];
  const target = DICTIONARIES[id] || {};
  return Object.keys(target).filter((key) => reference[key] === undefined);
}

export default createTranslator;
