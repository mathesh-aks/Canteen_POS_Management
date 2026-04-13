import React, { createContext, useContext, useEffect, useState } from 'react';
import { User as FirebaseUser, onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';

export interface AppUser {
  uid: string;
  name: string;
  email: string;
  role: 'admin' | 'cashier' | 'customer';
  walletBalance: number;
  employeeId?: string;
  createdAt: string;
}

interface AuthContextType {
  user: AppUser | null;
  firebaseUser: FirebaseUser | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fUser) => {
      setFirebaseUser(fUser);
      
      if (!fUser) {
        setUser(null);
        setLoading(false);
        return;
      }

      // Check if user exists in Firestore
      try {
        const userRef = doc(db, 'users', fUser.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
          // Create default user
          const newUser: AppUser = {
            uid: fUser.uid,
            name: fUser.displayName || 'Unknown User',
            email: fUser.email || '',
            role: 'customer',
            walletBalance: 0,
            createdAt: new Date().toISOString()
          };
          
          await setDoc(userRef, newUser);
          setUser(newUser);
        } else {
          setUser(userSnap.data() as AppUser);
        }

        // Listen for user changes (like wallet balance updates)
        const unsubUser = onSnapshot(userRef, (doc) => {
          if (doc.exists()) {
            setUser(doc.data() as AppUser);
          }
        }, (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${fUser.uid}`);
        });

        setLoading(false);
        return () => unsubUser();

      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `users/${fUser.uid}`);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const login = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed", error);
    }
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ user, firebaseUser, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
