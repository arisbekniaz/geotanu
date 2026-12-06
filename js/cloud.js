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
    if (c === "deleted") return "Аккаунтың өшірілген. «Тіркелу» бетінен сол нөмір мен сол құпия сөзбен қайта тіркел.";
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

  // ---- Бір аккаунт — бір белсенді құрылғы (оқушылар; мұғалімге шектеу жоқ) ----
  // Кірген сайын жаңа сессия id жазылады; басқа құрылғыдағы ескі сессия мұны байқап, өзі шығады.
  const SESS = "geo_session";
  // signedHere: осы бетте кіру/тіркелу батырмасымен кірді — сессияны login()/register() өзі жазады,
  // сондықтан бет ашылғандағы тексеріс (checkSession) тек бұрыннан сақталған кіруге қолданылады
  let unwatch = null, loggingIn = false, signedHere = false;
  const isTeacherDoc = p => p && p.role === "teacher";
  async function claimSession(uid) {
    const id = (crypto.randomUUID && crypto.randomUUID()) || String(Math.random()).slice(2) + Date.now();
    localStorage.setItem(SESS, id);
    await F.updateDoc(F.doc(fs, "users", uid), { session: { id, at: F.serverTimestamp() } });
  }
  async function kicked(why = "device") {
    signedHere = false;
    sessionStorage.setItem("geo_kicked", why);
    localStorage.removeItem(SESS);
    if (unwatch) { unwatch(); unwatch = null; }
    await A.signOut(auth);
  }
  function watch(uid) {
    if (unwatch) unwatch();
    unwatch = F.onSnapshot(F.doc(fs, "users", uid), snap => {
      if (snap.metadata.hasPendingWrites) return;   // тек сервер растаған деректер (өз жазбамыздың «алдын ала» көрінісі емес)
      const d = snap.data();
      if (!d) { if (snap.exists() === false && state.profile && !isTeacherDoc(state.profile)) kicked("deleted"); return; }
      state.profile = { ...state.profile, ...d };
      if (!isTeacherDoc(d) && d.session && d.session.id !== localStorage.getItem(SESS)) kicked();
    }, () => {});
  }
  // Бет ашылғанда (бұрын кірген құрылғы): сессия сәйкес келмесе — шығарамыз
  async function checkSession(u, profile) {
    if (isTeacherDoc(profile)) { watch(u.uid); return true; }
    if (!profile.session) { await claimSession(u.uid); watch(u.uid); return true; }   // ескі аккаунттар
    if (profile.session.id !== localStorage.getItem(SESS)) { await kicked(); return false; }
    watch(u.uid); return true;
  }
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

    // loggingIn: кіру/тіркелу кезінде onAuthStateChanged сессияны тексермейді — оны осы функциялар өзі жазады
    async register({ name, phone, password }) {
      const p = normPhone(phone); if (!p) throw { code: "bad-phone" };
      loggingIn = true; signedHere = true;
      try {
        let cred;
        try { cred = await A.createUserWithEmailAndPassword(auth, emailOf(p), password); }
        catch (e) {
          // Нөмір тіркелген, бірақ мұғалім профильді өшірген болса — сол құпия сөзбен қайта тіркелуге болады
          if (!String(e.code).includes("email-already-in-use")) throw e;
          try { cred = await A.signInWithEmailAndPassword(auth, emailOf(p), password); } catch (_) { throw e; }
          if (await loadProfile(cred.user)) { await A.signOut(auth); throw e; }
        }
        const profile = { name: String(name).trim().slice(0, 60), phone: p, role: "student", premiumUntil: null,
          createdAt: F.serverTimestamp(), progress: { results: [], mistakes: {}, maps: {} } };
        await F.setDoc(F.doc(fs, "users", cred.user.uid), profile);
        await claimSession(cred.user.uid);
        state.user = cred.user; state.profile = await loadProfile(cred.user);
        watch(cred.user.uid);
        return state.profile;
      } finally { loggingIn = false; }
    },
    async login({ phone, password }) {
      const p = normPhone(phone); if (!p) throw { code: "bad-phone" };
      loggingIn = true; signedHere = true;
      try {
        const cred = await A.signInWithEmailAndPassword(auth, emailOf(p), password);
        let prof = await loadProfile(cred.user);
        if (!prof) { await A.signOut(auth); throw { code: "deleted" }; }
        if (prof && !isTeacherDoc(prof)) { await claimSession(cred.user.uid); prof = await loadProfile(cred.user); }
        state.user = cred.user; state.profile = prof;
        watch(cred.user.uid);
        return state.profile;
      } finally { loggingIn = false; }
    },
    // Оқушы өз құпия сөзін өзгертеді (ағымдағысын растап)
    async changePassword(current, next) {
      const u = auth.currentUser;
      await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, current));
      await A.updatePassword(u, next);
    },
    async logout() { signedHere = false; await api.flush(); if (unwatch) { unwatch(); unwatch = null; } localStorage.removeItem(SESS); await A.signOut(auth); state.user = null; state.profile = null; },
    // Басқа құрылғыдан кіргендіктен осы жерден шығарылды ма (бір рет көрсетіледі)
    takeKicked() { const k = sessionStorage.getItem("geo_kicked"); sessionStorage.removeItem("geo_kicked"); return k; },
    // Мұғалім: оқушыны өшіру (профиль, прогресс, соңғы 12 айдағы рейтинг). Кіру логинін өшіру — сервер функциясымен (Blaze).
    async deleteStudent(uid) {
      const b = F.writeBatch(fs);
      for (let i = 0; i < 12; i++) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); b.delete(F.doc(fs, "rating", d.toISOString().slice(0, 7), "users", uid)); }
      b.delete(F.doc(fs, "users", uid));
      await b.commit();
    },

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
    async loadPremium() {   // тек тапсырмалар; слайдтар — қажет кезде (loadSlides)
      const q = F.query(F.collection(fs, "content"), F.where("kind", "in", ["mock", "topic", "mini"]));
      return (await F.getDocs(q)).docs.map(d => d.data());
    },
    // Премиум слайд жинағы: бөліктерді оқып, беттерді blob-URL етеміз
    async loadSlides(deck, chunks) {
      const docs = await Promise.all(Array.from({ length: chunks }, (_, k) => F.getDoc(F.doc(fs, "content", `slides-${deck}-${k + 1}`))));
      if (docs.some(d => !d.exists())) throw new Error("Слайдтар әлі жүктелмеген (мұғалім кабинетінен premium.json-ды жүктеу керек).");
      const pages = docs.flatMap(d => d.data().pages);
      return Promise.all(pages.map(async u => URL.createObjectURL(await (await fetch(u)).blob())));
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
    // Пакет: ≤400 құжат және ≤~8 МБ (Firestore сұранысы ≤10 МБ; слайд бөліктері ~0,7 МБ)
    async uploadContent(items, onProgress) {
      let i = 0;
      while (i < items.length) {
        const b = F.writeBatch(fs); let n = 0, size = 0;
        while (i < items.length && n < 400) {
          const len = JSON.stringify(items[i]).length;
          if (n && size + len > 8e6) break;
          b.set(F.doc(fs, "content", items[i].id), { ...items[i], uploadedAt: F.serverTimestamp() });
          n++; size += len; i++;
        }
        await b.commit();
        if (onProgress) onProgress(i, items.length);
      }
    },
  };

  // Бет жабылар алдында сақталмағанын жіберуге тырысамыз
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") api.flush().catch(() => {}); });

  A.onAuthStateChanged(auth, async u => {
    const first = !window.GEO_CLOUD;
    state.user = u;
    try {
      state.profile = u ? await loadProfile(u) : null;
      // Кіру/тіркелу батырмасынан келген өзгерісте сессияны login()/register() өзі жазады
      // Аккаунт бар, профиль жоқ (мұғалім өшірген) — шығарамыз
      if (u && !state.profile && !loggingIn && !signedHere) { await kicked("deleted"); return; }
      if (u && state.profile && !loggingIn && !signedHere && !(await checkSession(u, state.profile))) return;
    } catch (e) { state.profile = null; console.error(e); }
    window.GEO_CLOUD = api;
    window.dispatchEvent(new Event(first ? "geo-cloud" : "geo-auth"));
  });
}
