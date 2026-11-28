// GEO tanu — Firebase: кіру (телефон + құпия сөз), прогресс, рейтинг, премиум мазмұн, мұғалім кабинеті.
// app.js-ке window.GEO_CLOUD береді. Firebase конфигі жоқ болса — ештеңе істемейді (жергілікті режим).
const CFG = window.GEO_CONFIG || {};
const V = "13.4.0";
const NOOP = { enabled: false };

if (!CFG.firebase) {
  window.GEO_CLOUD = NOOP;
  window.dispatchEvent(new Event("geo-cloud"));
} else {
  const [{ initializeApp }, A, F, FN] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-functions.js`),
  ]);
  const app = initializeApp(CFG.firebase);
  const auth = A.getAuth(app);
  const fs = F.getFirestore(app);
  const fns = FN.getFunctions(app, "europe-west3");
  if (CFG.emulator) {
    A.connectAuthEmulator(auth, `http://${CFG.emulator.host}:${CFG.emulator.auth}`, { disableWarnings: true });
    F.connectFirestoreEmulator(fs, CFG.emulator.host, CFG.emulator.firestore);
    if (CFG.emulator.functions) FN.connectFunctionsEmulator(fns, CFG.emulator.host, CFG.emulator.functions);
  }
  await A.setPersistence(auth, A.browserLocalPersistence);

  const digits = s => String(s || "").replace(/\D/g, "");
  // +7 7XX XXX XX XX → 77XXXXXXXXX
  function normPhone(s) {
    let d = digits(s);
    if (d.length === 10 && d[0] === "7") d = "7" + d;
    if (d.length === 11 && d[0] === "8") d = "7" + d.slice(1);
    return /^77\d{9}$/.test(d) ? d : null;
  }
  const emailOf = phone => `${phone}@${CFG.emailDomain || "phone.geotanu.app"}`;
  const month = (t = Date.now()) => new Date(t).toISOString().slice(0, 7);
  const errText = e => {
    const c = (e && e.code) || "";
    if (c.includes("email-already-in-use")) return "Бұл нөмір тіркелген. «Кіру» бетінен кір.";
    if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found")) return "Нөмір немесе құпия сөз қате.";
    if (c.includes("weak-password")) return "Құпия сөз кемінде 6 таңбадан тұруы керек.";
    if (c.includes("too-many-requests")) return "Тым көп әрекет. Біраз уақыттан кейін қайталап көр.";
    if (c.includes("network")) return "Интернет байланысы жоқ.";
    if (c.includes("permission-denied")) return "Бұл әрекетке рұқсат жоқ.";
    if (c.includes("requires-recent-login")) return "Қауіпсіздік үшін шығып, қайта кіріп, сосын құпия сөзді өзгерт.";
    if (c.includes("functions/not-found") || c.includes("functions/internal") || c.includes("functions/unavailable")) return "Сервер функциясы әлі қосылмаған немесе қолжетімсіз.";
    return "Қате: " + (c || (e && e.message) || e);
  };

  const state = { user: null, profile: null };
  let saveTimer = null, pending = null;

  async function loadProfile(u) {
    const snap = await F.getDoc(F.doc(fs, "users", u.uid));
    return snap.exists() ? snap.data() : null;
  }

  const api = {
    enabled: true,
    state, normPhone, errText, month,
    get user() { return state.user; },
    get profile() { return state.profile; },
    isTeacher: () => state.profile && state.profile.role === "teacher",
    isPremium: () => !!state.profile && (state.profile.role === "teacher" ||
      (state.profile.premiumUntil && state.profile.premiumUntil.toMillis() > Date.now())),

    async register({ name, phone, password }) {
      const p = normPhone(phone); if (!p) throw { code: "bad-phone" };
      const cred = await A.createUserWithEmailAndPassword(auth, emailOf(p), password);
      const profile = { name: String(name).trim().slice(0, 60), phone: p, role: "student", premiumUntil: null,
        createdAt: F.serverTimestamp(), progress: { results: [], mistakes: {}, maps: {} } };
      await F.setDoc(F.doc(fs, "users", cred.user.uid), profile);
      state.user = cred.user; state.profile = await loadProfile(cred.user);
      return state.profile;
    },
    async login({ phone, password }) {
      const p = normPhone(phone); if (!p) throw { code: "bad-phone" };
      const cred = await A.signInWithEmailAndPassword(auth, emailOf(p), password);
      state.user = cred.user; state.profile = await loadProfile(cred.user);
      return state.profile;
    },
    // Оқушы өз құпия сөзін өзгертеді (ағымдағысын растап)
    async changePassword(current, next) {
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, current));
      await A.updatePassword(u, next);
    },
    async logout() { await api.flush(); await A.signOut(auth); state.user = null; state.profile = null; },

    // Прогресс: жиі өзгереді — 1,5 с кідіріспен жазамыз; flush() — дереу
    saveProgress(progress, rating) {
      if (!state.user) return;
      pending = { progress, rating };
      clearTimeout(saveTimer);
      saveTimer = setTimeout(api.flush, 1500);
    },
    async flush() {
      clearTimeout(saveTimer);
      if (!pending || !state.user) return;
      const { progress, rating } = pending; pending = null;
      const uid = state.user.uid;
      await F.updateDoc(F.doc(fs, "users", uid), { progress, updatedAt: F.serverTimestamp() });
      if (rating) await F.setDoc(F.doc(fs, "rating", rating.month, "users", uid),
        { name: state.profile.name, score: rating.score, tests: rating.tests, updatedAt: F.serverTimestamp() });
    },

    // Премиум мазмұн (оқуға рұқсат: премиум оқушы немесе мұғалім)
    async loadPremium() {
      const snap = await F.getDocs(F.collection(fs, "content"));
      return snap.docs.map(d => d.data());
    },

    async ratingTop(m = month(), n = 50) {
      const q = F.query(F.collection(fs, "rating", m, "users"), F.orderBy("score", "desc"), F.limit(n));
      return (await F.getDocs(q)).docs.map(d => ({ uid: d.id, ...d.data() }));
    },

    // ---- Мұғалім ----
    async listStudents() {
      const snap = await F.getDocs(F.collection(fs, "users"));
      return snap.docs.map(d => ({ uid: d.id, ...d.data() }));
    },
    async setPremium(uid, days) {
      const until = days ? F.Timestamp.fromMillis(Date.now() + days * 864e5) : null;
      await F.updateDoc(F.doc(fs, "users", uid), { premiumUntil: until });
      return until;
    },
    // Мұғалім: оқушыға уақытша құпия сөз (сервер функциясы, Blaze)
    async resetPassword(uid) {
      const res = await FN.httpsCallable(fns, "resetStudentPassword")({ uid });
      return res.data;
    },
    async uploadContent(items) {
      for (let i = 0; i < items.length; i += 400) {
        const b = F.writeBatch(fs);
        items.slice(i, i + 400).forEach(it => b.set(F.doc(fs, "content", it.id), { ...it, uploadedAt: F.serverTimestamp() }));
        await b.commit();
      }
    },
  };

  // Бет жабылар алдында сақталмағанын жіберуге тырысамыз
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") api.flush().catch(() => {}); });

  A.onAuthStateChanged(auth, async u => {
    const first = !window.GEO_CLOUD;
    state.user = u;
    try { state.profile = u ? await loadProfile(u) : null; } catch (e) { state.profile = null; console.error(e); }
    window.GEO_CLOUD = api;
    window.dispatchEvent(new Event(first ? "geo-cloud" : "geo-auth"));
  });
}
