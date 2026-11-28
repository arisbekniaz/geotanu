// GEO tanu — сервер жағындағы функциялар (Firebase Cloud Functions, Blaze тарифі).
// resetStudentPassword: мұғалім оқушыға уақытша құпия сөз береді (оқушы ұмытқанда).
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const crypto = require("crypto");

initializeApp();

// Оқушыға телефонмен айтуға оңай: «geo» + 6 цифр (шатасатын әріп жоқ)
function tempPassword() {
  return "geo" + String(crypto.randomInt(100000, 1000000));
}

exports.resetStudentPassword = onCall({ region: "europe-west3", maxInstances: 2 }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Кіру керек.");
  const db = getFirestore();
  const me = await db.doc(`users/${req.auth.uid}`).get();
  if (!me.exists || me.get("role") !== "teacher") throw new HttpsError("permission-denied", "Тек мұғалім.");

  const uid = String((req.data && req.data.uid) || "");
  if (!uid || uid === req.auth.uid) throw new HttpsError("invalid-argument", "Оқушы көрсетілмеген.");
  const st = await db.doc(`users/${uid}`).get();
  if (!st.exists) throw new HttpsError("not-found", "Оқушы табылмады.");
  if (st.get("role") === "teacher") throw new HttpsError("permission-denied", "Мұғалімнің құпия сөзін бұлай өзгертуге болмайды.");

  const password = tempPassword();
  await getAuth().updateUser(uid, { password });
  await getAuth().revokeRefreshTokens(uid);   // ескі құрылғылардағы сессиялар жабылады
  await db.doc(`users/${uid}`).update({ passwordResetAt: FieldValue.serverTimestamp() });
  return { password, phone: st.get("phone"), name: st.get("name") };
});
