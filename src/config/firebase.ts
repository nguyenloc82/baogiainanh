import { getApps, initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBoR-sz1hjQ8OuXdK-7E5btZOPh4q7yaQg',
  authDomain: 'databaogiainanh.firebaseapp.com',
  projectId: 'databaogiainanh',
  storageBucket: 'databaogiainanh.firebasestorage.app',
  messagingSenderId: '813671734121',
  appId: '1:813671734121:web:374d5a9c0be4a5d1197bf8',
  measurementId: 'G-2NXV4CP7VS',
};

export const firebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const firestoreDb = getFirestore(firebaseApp);
