// TSY Services — shared Firebase (Firestore) helpers + simple admin login.
// Used by home.html (save bookings / join requests) and admin.html (read & manage them).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, orderBy,
  onSnapshot, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDro-9wKLBW1RoPO4OAfQmPkr4KpdUcqKo",
  authDomain: "atozcoonect.firebaseapp.com",
  projectId: "atozcoonect",
  storageBucket: "atozcoonect.firebasestorage.app",
  messagingSenderId: "574695236780",
  appId: "1:574695236780:web:ef7ac97de71cd6c3452b09",
  measurementId: "G-7LMV0BHMZ0"
};

export const COLLECTIONS = { booking: "bookings", join: "joinRequests", customer: "customers" };

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

/* ---------------- Admin login (name + mobile number) ----------------
   Only a SHA-256 fingerprint of "name|number" is stored here, not the number itself.
   To change the login, put the new fingerprint of "newname|newnumber" in ADMIN_KEY. */
const ADMIN_KEY = "84063454e9c445529ba4616d9c6e229609eea54bd8592236f06969a582fc4797";
const SESSION = "tsyAdminSession";

async function fingerprint(name, phone) {
  const text = `${String(name).trim().toLowerCase()}|${String(phone).replace(/\D/g, "")}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** true when name + number are the admin's. Also remembers the login on this device. */
export async function adminLogin(name, phone) {
  const ok = (await fingerprint(name, phone)) === ADMIN_KEY;
  if (ok) localStorage.setItem(SESSION, ADMIN_KEY);
  return ok;
}
export const isLoggedIn = () => localStorage.getItem(SESSION) === ADMIN_KEY;
export const logout = () => localStorage.removeItem(SESSION);

/* ---------------- Data ---------------- */

/** Save a new booking / join request. The reference number is the document id. */
export function saveRecord(kind, ref, data) {
  return setDoc(doc(db, COLLECTIONS[kind], ref), {
    ...data, ref, status: "New", createdAt: serverTimestamp()
  });
}

/** Create or update a customer (document id = mobile number).
    booked = true also adds 1 to their booking count and remembers their address. */
export async function saveCustomer({ name, phone, address, area, pincode }, booked = false) {
  const ref = doc(db, COLLECTIONS.customer, phone);
  const snap = await getDoc(ref);
  const info = { name };
  if (address) Object.assign(info, { address, area, pincode });
  if (!snap.exists()) {
    await setDoc(ref, {
      ...info, phone, source: "website", bookings: booked ? 1 : 0,
      createdAt: serverTimestamp(), lastSeen: serverTimestamp(),
      ...(booked ? { lastBookingAt: serverTimestamp() } : {})
    });
  } else {
    await updateDoc(ref, {
      ...info, lastSeen: serverTimestamp(),
      ...(booked ? { bookings: increment(1), lastBookingAt: serverTimestamp() } : {})
    });
  }
}

/** Live list of a collection, newest first. Returns an unsubscribe function. */
export function listen(kind, onData, onError) {
  const q = query(collection(db, COLLECTIONS[kind]), orderBy("createdAt", "desc"));
  return onSnapshot(q, snap => {
    onData(snap.docs.map(d => {
      const v = d.data({ serverTimestamps: "estimate" });
      const t = x => x && x.toDate ? x.toDate() : null;
      return { id: d.id, ...v, createdAt: t(v.createdAt) || new Date(), lastBookingAt: t(v.lastBookingAt), lastSeen: t(v.lastSeen) };
    }), snap.docChanges());
  }, onError);
}

export const setStatus = (kind, id, status) =>
  updateDoc(doc(db, COLLECTIONS[kind], id), { status, updatedAt: serverTimestamp() });
