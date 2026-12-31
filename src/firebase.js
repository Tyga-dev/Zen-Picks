import {initializeApp} from 'firebase/app';
import {getAuth} from 'firebase/auth';
import {getFirestore} from 'firebase/firestore';

const app=initializeApp({
  apiKey:'AIzaSyA6Hg0BgR7RHJDuk1go5htLqfFCN40nurs',
  authDomain:'zenpicks-1dc69.firebaseapp.com',
  projectId:'zenpicks-1dc69',
  storageBucket:'zenpicks-1dc69.firebasestorage.app',
  messagingSenderId:'15480678355',
  appId:'1:15480678355:web:e0d066ec9f1d72ed24f126'
});
export const auth=getAuth(app);
export const db=getFirestore(app);
export const ADMIN='zenpickssupport@gmail.com '; // your admin email, lowercase
