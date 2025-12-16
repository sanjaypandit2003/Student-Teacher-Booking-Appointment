// ==========================================
// 1. FIREBASE CONFIGURATION & IMPORTS
// ==========================================
// Importing from the CDN version for modular functionality
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { 
    getAuth, 
    signInWithEmailAndPassword, 
    createUserWithEmailAndPassword,
    signOut 
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { 
    getFirestore, 
    doc, 
    getDoc, 
    setDoc 
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyCz8BazrSiJZXRGByUjD_NRW1gGMm1PnUE",
    authDomain: "studentteacherbooking-b13c9.firebaseapp.com",
    projectId: "studentteacherbooking-b13c9",
    storageBucket: "studentteacherbooking-b13c9.firebasestorage.app",
    messagingSenderId: "926201582008",
    appId: "1:926201582008:web:c44fe3a42208361d0fbf4d",
    measurementId: "G-WBZTPHT5PB"
};

// Initialize Firebase services
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// ==========================================
// 2. LOGIN LOGIC (Red Button)
// ==========================================
const loginBtn = document.getElementById('loginBtn');

if(loginBtn) {
    loginBtn.addEventListener('click', async () => {
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-pass').value;
        // Get the role selected in the UI tabs (set by inline script in HTML)
        const role = window.currentRole;

        if (!email || !password) {
            alert("Please enter both email and password.");
            return;
        }

        // UX: Disable button and show loading state
        const originalText = loginBtn.innerText;
        loginBtn.innerText = "Checking...";
        loginBtn.style.opacity = "0.7";

        try {
            // A. Authenticate with Firebase Auth
            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            // B. Check Database for user details (Role verification)
            // We need to fetch the user's document to see if they are actually a 'student' or 'teacher'
            const userDoc = await getDoc(doc(db, "users", user.uid));

            if (userDoc.exists()) {
                const userData = userDoc.data();
                
                // C. Verify Role Matches
                // Prevent a 'student' from logging in via the 'teacher' tab and vice versa
                if (userData.role === role || userData.role === 'admin') {
                    console.log("Login Success");
                    // D. Redirect based on role
                    if (userData.role === 'admin') window.location.href = 'admin.html';
                    else if (userData.role === 'teacher') window.location.href = 'teacher.html';
                    else window.location.href = 'student.html';
                } else {
                    alert(`Account Mismatch: You are a ${userData.role}. Please switch tabs.`);
                    resetBtn();
                }
            } else {
                alert("No user record found.");
                resetBtn();
            }

        } catch (error) {
            console.error("Login Error:", error);
            alert("Login Failed: " + error.message);
            resetBtn();
        }

        // Helper to restore button state
        function resetBtn() {
            loginBtn.innerText = originalText;
            loginBtn.style.opacity = "1";
        }
    });
}

// ==========================================
// 3. CREATE ACCOUNT LOGIC (Green Button)
// ==========================================
const signupBtn = document.getElementById('signupBtn');

if(signupBtn) {
    signupBtn.addEventListener('click', async () => {
        const name = document.getElementById('signup-name').value;
        const email = document.getElementById('signup-email').value;
        const password = document.getElementById('signup-pass').value;
        const confirmPass = document.getElementById('signup-confirm').value;
        const role = window.currentRole; // Grab role from UI tabs

        // Validation
        if (!name || !email || !password || !confirmPass) {
            alert("Please fill in all fields.");
            return;
        }

        if (password !== confirmPass) {
            alert("Passwords do not match.");
            return;
        }

        if (password.length < 6) {
            alert("Password must be at least 6 characters.");
            return;
        }

        // UX: Show processing state
        const originalText = signupBtn.innerText;
        signupBtn.innerText = "Creating...";
        signupBtn.style.opacity = "0.7";
        signupBtn.disabled = true;

        try {
            // A. Create User in Firebase Auth
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            // B. Save User Details to Firestore
            // This is crucial: Auth only holds email/pass. Firestore holds the Name and Role.
            await setDoc(doc(db, "users", user.uid), {
                name: name,
                email: email,
                role: role,
                isApproved: true, // Auto-approve for now
                createdAt: new Date().toISOString()
            });

            // C. Sign Out Immediately 
            // We force sign-out so the user is taken back to the Login screen to log in manually.
            await signOut(auth);

            alert("Account Created Successfully! Please login to continue.");
            
            // D. Switch back to Login View & Clear Inputs
            window.switchView('login');
            
            document.getElementById('signup-name').value = '';
            document.getElementById('signup-email').value = '';
            document.getElementById('signup-pass').value = '';
            document.getElementById('signup-confirm').value = '';

        } catch (error) {
            console.error("Signup Error:", error);
            let msg = error.message;
            if(error.code === 'auth/email-already-in-use') msg = "This email is already in use.";
            alert("Error: " + msg);
        } finally {
            // Always reset button, even if error occurred
            signupBtn.innerText = originalText;
            signupBtn.style.opacity = "1";
            signupBtn.disabled = false;
        }
    });
}