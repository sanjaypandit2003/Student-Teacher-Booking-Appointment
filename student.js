import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getFirestore, collection, query, where, getDocs, addDoc, onSnapshot, serverTimestamp, doc, updateDoc, getDoc, setDoc, orderBy, deleteDoc, writeBatch } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// --- FIREBASE CONFIGURATION ---
const firebaseConfig = {
  apiKey: "AIzaSyCz8BazrSiJZXRGByUjD_NRW1gGMm1PnUE",
  authDomain: "studentteacherbooking-b13c9.firebaseapp.com",
  projectId: "studentteacherbooking-b13c9",
  storageBucket: "studentteacherbooking-b13c9.firebasestorage.app",
  messagingSenderId: "926201582008",
  appId: "1:926201582008:web:c44fe3a42208361d0fbf4d",
  measurementId: "G-WBZTPHT5PB"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- GLOBAL STATE ---
let allTeachers = []; // Stores teacher list locally for search
let selectedTeacher = null; // Currently selected teacher for booking
let bookingDate = "24"; // Default dummy date
let bookingTime = "09:30 AM";
let currentChatId = null;
let currentUserDoc = null;
let lastView = 'home'; // Tracking nav history for back buttons

// --- AUTHENTICATION LOGIC ---
// Listen for login/logout state changes
onAuthStateChanged(auth, async (user) => {
    if (user) {
        // User is signed in: Show dashboard, hide auth, load data
        document.getElementById('auth-section').classList.add('hidden');
        document.getElementById('dashboard-section').classList.remove('hidden');
        loadUserProfile(user.uid);
        loadTeachers();
        loadMyBookings(user.uid);
    } else {
        // User is signed out: Show auth, hide dashboard
        document.getElementById('auth-section').classList.remove('hidden');
        document.getElementById('dashboard-section').classList.add('hidden');
    }
});

window.logout = async () => {
    await signOut(auth);
    window.location.href = "index.html"; // Redirect to landing
};

// --- PROFILE MANAGEMENT ---
async function loadUserProfile(uid) {
    const docRef = doc(db, "users", uid);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
        currentUserDoc = docSnap.data();
        updateProfileUI(currentUserDoc);
    } else {
        // Fallback if no profile data exists in Firestore
        updateProfileUI({ name: "Student", grade: "Grade 11", school: "High School", stream: "General" });
    }
}

// Update the DOM elements with user profile data
function updateProfileUI(data) {
    document.getElementById('user-name-display').innerText = data.name || "Student";
    document.getElementById('profile-name').innerText = data.name || "Student Name";
    document.getElementById('profile-grade').innerText = data.grade || "Grade 11";
    document.getElementById('profile-stream').innerText = data.stream || "Science Stream";
    document.getElementById('profile-school').innerText = data.school || "Lincoln High School";
}

// Navigation helpers for Profile Views
window.openProfile = () => {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    switchView('profile');
};

window.openEditProfile = () => {
    // Pre-fill inputs with current values
    document.getElementById('edit-name').value = document.getElementById('profile-name').innerText;
    document.getElementById('edit-grade').value = document.getElementById('profile-grade').innerText;
    document.getElementById('edit-stream').value = document.getElementById('profile-stream').innerText;
    document.getElementById('edit-school').value = document.getElementById('profile-school').innerText;
    switchView('edit-profile');
};

// Commit profile changes to Firestore
window.saveProfileChanges = async () => {
    const newName = document.getElementById('edit-name').value;
    const newGrade = document.getElementById('edit-grade').value;
    const newStream = document.getElementById('edit-stream').value;
    const newSchool = document.getElementById('edit-school').value;

    if (!auth.currentUser) return;

    try {
        const userRef = doc(db, "users", auth.currentUser.uid);
        // Using merge: true to avoid overwriting other fields (like photoURL)
        await setDoc(userRef, { name: newName, grade: newGrade, stream: newStream, school: newSchool, role: 'student' }, { merge: true });
        updateProfileUI({ name: newName, grade: newGrade, stream: newStream, school: newSchool });
        alert("Profile Updated!");
        openProfile();
    } catch (e) { alert("Error saving profile: " + e.message); }
};

window.openPreferences = () => { switchView('preferences'); };
window.openAcademicProgress = () => { switchView('academic-progress'); };

// Load a few teachers as "Saved" (Simulated for now by slicing the main list)
window.openSavedTeachers = () => {
    const container = document.getElementById('saved-teachers-list');
    container.innerHTML = "";
    const saved = allTeachers.slice(0, 3);
    saved.forEach(t => {
        const img = t.photoURL ? `<img src="${t.photoURL}" class="st-img">` : `<div style="width:55px;height:55px;background:#333;border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;">${t.name.charAt(0)}</div>`;
        container.innerHTML += `
        <div class="saved-teacher-card">
            <div class="st-info">
                ${img}
                <div><h4 style="margin:0;color:var(--text-main);">${t.name}</h4><span style="font-size:0.85rem;color:#00e676;">${t.subject || 'Teacher'}</span></div>
            </div>
            <div class="st-btns">
                <button class="btn-outline" onclick="openChat('temp_${t.id}', '${t.name}')">Message</button>
                <button class="btn-fill" onclick="openBookingWizard('${t.id}')">Book Lesson</button>
            </div>
        </div>`;
    });
    switchView('saved-teachers');
};

// UI Toggles
window.toggleDarkMode = () => {
    const isChecked = document.getElementById('dark-mode-toggle').checked;
    if(isChecked) { document.body.classList.remove('light-mode'); } 
    else { document.body.classList.add('light-mode'); }
};

// --- TEACHER DATA & SEARCH ---
async function loadTeachers() {
    const q = query(collection(db, "users"), where("role", "==", "teacher"));
    const snapshot = await getDocs(q);
    allTeachers = [];
    snapshot.forEach(doc => { let t = doc.data(); t.id = doc.id; allTeachers.push(t); });
    renderTeachers(allTeachers);
}

function renderTeachers(list) {
    const grid = document.getElementById('teachers-grid');
    grid.innerHTML = "";
    list.forEach(t => {
        // Fallback for missing avatar
        const img = t.photoURL ? `<img src="${t.photoURL}" class="t-img">` : `<div class="t-img" style="display:flex;align-items:center;justify-content:center;color:white;">${t.name.charAt(0)}</div>`;
        grid.innerHTML += `
        <div class="t-card-lg">
            <div class="t-head">${img}<div class="t-info"><h3>${t.name}</h3><span>Dept. of ${t.subject || 'General'}</span></div></div>
            <div class="t-actions"><button class="btn-view" onclick="openBookingWizard('${t.id}')">View Profile</button><button class="btn-book" onclick="openBookingWizard('${t.id}')">Book Now</button></div>
        </div>`;
    });
}

// Client-side search filtering
window.filterTeachers = () => {
    const term = document.getElementById('search-input').value.toLowerCase();
    renderTeachers(allTeachers.filter(t => t.name.toLowerCase().includes(term)));
};

// --- BOOKING LOGIC ---
window.openBookingWizard = (teacherId) => {
    selectedTeacher = allTeachers.find(t => t.id === teacherId);
    if (!selectedTeacher) return;
    document.getElementById('book-t-name').innerText = selectedTeacher.name;
    document.getElementById('book-t-dept').innerText = selectedTeacher.subject || "Teacher";
    switchView('booking');
};

window.confirmBooking = async () => {
    if(!selectedTeacher) return;
    try {
        // Construct ISO date string (simplified for demo)
        const fullDate = new Date(new Date().getFullYear(), new Date().getMonth(), parseInt(bookingDate)).toISOString();
        
        await addDoc(collection(db, "bookings"), {
            studentId: auth.currentUser.uid,
            studentName: auth.currentUser.displayName || "Student",
            teacherId: selectedTeacher.id,
            teacherName: selectedTeacher.name,
            subject: selectedTeacher.subject || "General",
            bookingDate: fullDate,
            displayTime: bookingTime,
            status: "pending", // Default status requires teacher approval
            createdAt: serverTimestamp()
        });
        alert("Booking Request Sent!");
        switchView('history', document.querySelectorAll('.nav-item')[4]);
    } catch (e) { console.error(e); }
};

// --- DATA MANAGEMENT (DELETE/CLEAR) ---

// Delete a single booking (works for History and Messages views)
window.deleteBooking = async (id) => {
    if(confirm("Are you sure you want to delete this? This action cannot be undone.")) {
        try {
            await deleteDoc(doc(db, "bookings", id));
            // No need to manually refresh UI; onSnapshot handles it
        } catch (e) {
            alert("Error deleting: " + e.message);
        }
    }
};

// Clear ALL history for the current user
window.clearAllHistory = async () => {
    if(!confirm("Are you sure you want to clear ALL booking history? This will remove every record permanently.")) return;
    
    const uid = auth.currentUser.uid;
    const q = query(collection(db, "bookings"), where("studentId", "==", uid));
    const snapshot = await getDocs(q);
    
    // Use Batch write for atomic deletion of multiple docs
    const batch = writeBatch(db);
    snapshot.forEach(doc => {
        batch.delete(doc.ref);
    });

    try {
        await batch.commit();
        alert("History cleared successfully.");
    } catch (e) {
        alert("Error clearing history: " + e.message);
    }
};

// Clear ALL active conversation messages
window.clearAllMessages = async () => {
    if(!confirm("Clear all active conversations? This will cancel all approved bookings.")) return;

    const uid = auth.currentUser.uid;
    // Only delete "approved" ones which show up in messages view
    const q = query(collection(db, "bookings"), where("studentId", "==", uid), where("status", "==", "approved"));
    const snapshot = await getDocs(q);
    
    if(snapshot.empty) {
        alert("No messages to clear.");
        return;
    }

    const batch = writeBatch(db);
    snapshot.forEach(doc => {
        batch.delete(doc.ref);
    });

    try {
        await batch.commit();
        alert("All messages cleared.");
        loadConversations(); // Refresh manual load
    } catch (e) {
        alert("Error clearing messages: " + e.message);
    }
};

// --- REAL-TIME LISTENERS ---

// Watch for booking updates (Real-time sync)
function loadMyBookings(uid) {
    const q = query(collection(db, "bookings"), where("studentId", "==", uid));
    
    // onSnapshot automatically updates UI when DB changes
    onSnapshot(q, (snapshot) => {
        const list = document.getElementById('history-list');
        const dash = document.getElementById('dashboard-upcoming');
        if(snapshot.empty) { list.innerHTML = "<p style='text-align:center;color:#666;'>No bookings.</p>"; dash.innerHTML = list.innerHTML; return; }
        
        let bookings = [];
        snapshot.forEach(doc => bookings.push({ id: doc.id, ...doc.data() }));
        // Sort by newest first
        bookings.sort((a,b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

        let html = "";
        bookings.forEach(b => {
            let status = b.status === "approved" ? "Confirmed" : "Pending Approval";
            let cls = b.status === "approved" ? "status-approved" : "status-pending";
            // Show Chat button only if approved
            let btn = b.status === "approved" ? `<button onclick="openChat('${b.id}', '${b.teacherName}')" style="margin-top:10px;background:#1f2f25;color:#00e676;border:1px solid #00e676;padding:5px 10px;border-radius:6px;cursor:pointer;">Chat</button>` : "";
            
            html += `
            <div class="history-card">
                <div>
                    <h3 style="margin:0 0 5px 0;color:var(--text-main);">${b.subject}</h3>
                    <div style="color:var(--text-muted);font-size:0.9rem;">${b.teacherName}</div>
                    <div style="color:var(--text-muted);font-size:0.85rem;">Oct ${new Date(b.bookingDate).getDate()} • ${b.displayTime}</div>
                </div>
                <div style="text-align:right;">
                    <span class="status-badge ${cls}">${status}</span>
                    <div style="display:flex; justify-content:flex-end; align-items:center; margin-top:10px; gap:5px;">
                        ${btn}
                        <button class="del-btn" onclick="deleteBooking('${b.id}')" title="Delete"><i class="fa-solid fa-trash"></i></button>
                    </div>
                </div>
            </div>`;
        });
        list.innerHTML = html;
        dash.innerHTML = html;
    });
}

// Manually load conversations (Bookings with 'Approved' status)
window.openMessagesView = (navEl) => {
    switchView('messages', navEl);
    loadConversations();
};

function loadConversations() {
    const uid = auth.currentUser.uid;
    const q = query(collection(db, "bookings"), where("studentId", "==", uid), where("status", "==", "approved"));
    
    getDocs(q).then((snapshot) => {
        const container = document.getElementById('messages-list');
        if(snapshot.empty) {
            container.innerHTML = "<p style='text-align:center;color:#666;'>No active conversations.</p>";
            return;
        }

        let html = "";
        snapshot.forEach(doc => {
            const d = doc.data();
            const initial = d.teacherName.charAt(0);
            html += `
            <div class="message-card">
                <div class="msg-info">
                    <div style="width:55px;height:55px;background:#333;border-radius:50%;display:flex;align-items:center;justify-content:center;color:white;font-size:1.2rem;">${initial}</div>
                    <div>
                        <h4 style="margin:0 0 4px 0;color:var(--text-main);">${d.teacherName}</h4>
                        <span style="font-size:0.85rem;color:#00e676;">${d.subject} • Active</span>
                    </div>
                </div>
                <div style="display:flex;">
                    <div class="msg-btn" onclick="openChat('${doc.id}', '${d.teacherName}')" title="Open Chat">
                        <i class="fa-solid fa-comment-dots"></i>
                    </div>
                    <div class="msg-btn del-btn" onclick="deleteBooking('${doc.id}')" title="Delete Conversation">
                        <i class="fa-solid fa-trash"></i>
                    </div>
                </div>
            </div>`;
        });
        container.innerHTML = html;
    });
}

// --- CHAT FUNCTIONALITY ---
window.openChat = (id, name) => {
    currentChatId = id;
    document.getElementById('chat-t-name').innerText = name;
    
    // Hide all other views
    document.querySelectorAll('.view-section').forEach(el => el.classList.add('hidden'));
    document.getElementById('view-chat').classList.remove('hidden');
    
    // Load chat messages (Sub-collection of the specific booking)
    const q = query(collection(db, `bookings/${id}/messages`), orderBy("createdAt", "asc"));
    onSnapshot(q, (snap) => {
        const box = document.getElementById('chat-box');
        let html = `<div style="text-align:center;color:#666;font-size:0.8rem;margin:10px 0;">Session Started</div>`;
        snap.forEach(d => {
            const m = d.data();
            const cls = m.senderId === auth.currentUser.uid ? "msg-out" : "msg-in";
            html += `<div class="msg-bubble ${cls}">${m.text}</div>`;
        });
        box.innerHTML = html;
        box.scrollTop = box.scrollHeight; // Auto-scroll to bottom
    });
};

window.goBackFromChat = () => {
    switchView(lastView === 'chat' ? 'messages' : lastView);
};

window.sendMessage = async () => {
    const txt = document.getElementById('chat-input').value;
    if(!txt || !currentChatId) return;
    await addDoc(collection(db, `bookings/${currentChatId}/messages`), { text: txt, senderId: auth.currentUser.uid, createdAt: serverTimestamp() });
    document.getElementById('chat-input').value = "";
};

// --- HELPER FUNCTIONS ---
window.selectDate = (el, d) => { document.querySelectorAll('.cal-date').forEach(e=>e.classList.remove('active')); el.classList.add('active'); bookingDate = d; document.getElementById('sum-date').innerText=d; };
window.selectTime = (el, t) => { document.querySelectorAll('.time-chip').forEach(e=>e.classList.remove('active')); el.classList.add('active'); bookingTime = t; document.getElementById('sum-time').innerText=t; };

// Single Page Application (SPA) routing logic
window.switchView = (viewName, navEl) => {
    if (viewName !== 'chat') {
        lastView = viewName;
    }
    // Hide all views, then show selected one
    document.querySelectorAll('.view-section').forEach(el => el.classList.add('hidden'));
    document.getElementById(`view-${viewName}`).classList.remove('hidden');
    
    // Update Sidebar state
    if (navEl) { 
        document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active')); 
        navEl.classList.add('active'); 
    }
};