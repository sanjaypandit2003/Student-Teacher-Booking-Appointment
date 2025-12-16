// admin.js

// Firebase SDK Imports - using modular style for better tree-shaking/performance
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth, signOut, sendPasswordResetEmail, updateProfile, updateEmail, updatePassword } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { 
    getFirestore, collection, query, where, getDocs, updateDoc, doc, deleteDoc, getDoc, addDoc 
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { 
    getStorage, ref, uploadBytes, getDownloadURL 
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-storage.js";

// --- CONFIGURATION ---
// Standard Firebase config. 
const firebaseConfig = {
  apiKey: "AIzaSyCz8BazrSiJZXRGByUjD_NRW1gGMm1PnUE",
  authDomain: "studentteacherbooking-b13c9.firebaseapp.com",
  projectId: "studentteacherbooking-b13c9",
  storageBucket: "studentteacherbooking-b13c9.firebasestorage.app",
  messagingSenderId: "926201582008",
  appId: "1:926201582008:web:c44fe3a42208361d0fbf4d",
  measurementId: "G-WBZTPHT5PB"
};

// Initialize services
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

// --- INITIAL LOAD ---
// Kick off these fetches immediately when the admin panel loads
loadTeachers();
loadStudentRequests();
loadStats();

// --- DOM ELEMENTS SELECTION ---
// It's a bit of a laundry list, but grabbing them all here makes logic cleanly separated below.

// Edit Teacher Modal
const editOverlay = document.getElementById('section-teacher-edit');
const editRealId = document.getElementById('edit-real-id');
const editNameDisplay = document.getElementById('edit-name-display');
const editIdDisplay = document.getElementById('edit-id-display');
const inpName = document.getElementById('edit-name');
const inpDept = document.getElementById('edit-dept');
const inpSubj = document.getElementById('edit-subj');
const inpEmail = document.getElementById('edit-email');

// Add Teacher Modal
const addOverlay = document.getElementById('section-teacher-add');
const addPhotoInput = document.getElementById('add-photo-input');
const addPhotoPreview = document.getElementById('add-photo-preview');
const addName = document.getElementById('add-name');
const addDept = document.getElementById('add-dept');
const addSubj = document.getElementById('add-subj');
const addEmail = document.getElementById('add-email');

// Profile Overlay
const profileOverlay = document.getElementById('section-profile');
const profNameDisplay = document.getElementById('profile-name-display');
const profNameInput = document.getElementById('prof-name');
const profEmailInput = document.getElementById('prof-email');
const profIdInput = document.getElementById('prof-id');
const profSaveBtn = document.getElementById('btn-save-profile');
const profEditBtn = document.getElementById('profile-edit-btn');
const notifToggle = document.getElementById('notif-toggle');
const langDisplay = document.getElementById('lang-display');

// ===================================
// A. PROFILE & SETTINGS LOGIC
// ===================================

// Open the Admin Profile overlay and populate with current user data
window.openProfilePage = () => {
    profileOverlay.classList.add('active');
    const user = auth.currentUser;
    if(user) {
        profNameDisplay.innerText = user.displayName || "Admin";
        profNameInput.value = user.displayName || "";
        profEmailInput.value = user.email;
        profIdInput.value = user.uid; 
    }
    // Load local settings (these are just stored in browser for now)
    notifToggle.checked = localStorage.getItem('adminNotifications') === 'true';
    const savedLang = localStorage.getItem('adminLanguage');
    if(savedLang) langDisplay.innerText = savedLang;
}

// 1. CHANGE PASSWORD
window.openPasswordModal = () => {
    document.getElementById('modal-password').style.display = 'flex';
}

window.confirmChangePassword = async () => {
    const newPass = document.getElementById('new-password').value;
    if(!newPass || newPass.length < 6) return alert("Password must be at least 6 characters.");
    
    try {
        await updatePassword(auth.currentUser, newPass);
        alert("Password changed successfully!");
        document.getElementById('modal-password').style.display = 'none';
        document.getElementById('new-password').value = ""; // Clear for security
    } catch(e) {
        // Firebase requires a fresh login for sensitive changes like password
        if(e.code === 'auth/requires-recent-login') {
            alert("Security check: Please log out and log in again to change your password.");
        } else {
            alert("Error: " + e.message);
        }
    }
}

// 2. LANGUAGE SETTING
window.openLanguageModal = () => {
    document.getElementById('modal-language').style.display = 'flex';
}

window.setLanguage = (lang) => {
    // This is just a visual/preference toggle, doesn't actually translate the app yet
    langDisplay.innerText = lang;
    localStorage.setItem('adminLanguage', lang);
    document.getElementById('modal-language').style.display = 'none';
    alert(`Language changed to ${lang} (Virtual)`);
}

// 3. EDIT PROFILE
window.copyAdminID = () => {
    navigator.clipboard.writeText(profIdInput.value).then(() => alert("ID copied!"));
}

let isEditingProfile = false;
window.toggleEditProfile = () => {
    isEditingProfile = !isEditingProfile;
    // Toggle UI state between "View Mode" and "Edit Mode"
    if(isEditingProfile) {
        profEditBtn.innerText = "Cancel";
        profEditBtn.style.color = "#ff4d4d";
        profNameInput.disabled = false;
        profEmailInput.disabled = false;
        profSaveBtn.style.display = "flex";
        profNameInput.focus();
    } else {
        profEditBtn.innerText = "Edit";
        profEditBtn.style.color = "#4cf137";
        profNameInput.disabled = true;
        profEmailInput.disabled = true;
        profSaveBtn.style.display = "none";
        // Reset values if canceled
        if(auth.currentUser) {
            profNameInput.value = auth.currentUser.displayName || "";
            profEmailInput.value = auth.currentUser.email;
        }
    }
}

window.saveProfile = async () => {
    const newName = profNameInput.value;
    const newEmail = profEmailInput.value;
    if(!newName || !newEmail) return alert("Fields cannot be empty");
    
    try {
        await updateProfile(auth.currentUser, { displayName: newName });
        // Only update email if it actually changed (triggers verification usually)
        if(newEmail !== auth.currentUser.email) {
            await updateEmail(auth.currentUser, newEmail);
        }
        alert("Profile Updated!");
        profNameDisplay.innerText = newName;
        window.toggleEditProfile(); // Exit edit mode
    } catch(e) { alert("Error: " + e.message); }
}

window.toggleNotifications = () => {
    setTimeout(() => {
        localStorage.setItem('adminNotifications', notifToggle.checked);
    }, 100);
}

// ===================================
// B. IMAGE PREVIEW UTILITY
// ===================================
// Simple reader to show the user what image they picked before uploading
addPhotoInput.addEventListener('change', function(e) {
    const file = e.target.files[0];
    if(file) {
        const reader = new FileReader();
        reader.onload = function(e) { addPhotoPreview.src = e.target.result; }
        reader.readAsDataURL(file);
    }
});

// ===================================
// C. TEACHERS LIST
// ===================================
async function loadTeachers() {
    const list = document.getElementById('teacher-list');
    list.innerHTML = "<p style='color:#666'>Loading...</p>";

    try {
        // Query users collection where role is 'teacher'
        const q = query(collection(db, "users"), where("role", "==", "teacher"));
        const snapshot = await getDocs(q);

        if(snapshot.empty) {
            list.innerHTML = "<p>No teachers found.</p>";
            return;
        }

        list.innerHTML = ""; 

        snapshot.forEach(docSnap => {
            const t = docSnap.data();
            const id = docSnap.id;
            
            // Handle cases where user might not have a photo
            let avatarHtml;
            if (t.photoURL) {
                avatarHtml = `<img src="${t.photoURL}" class="avatar-img" alt="${t.name}">`;
            } else {
                avatarHtml = `<div class="avatar">${t.name.charAt(0).toUpperCase()}</div>`;
            }

            const html = `
            <div class="list-item" onclick="window.openEdit('${id}')">
                <div class="item-info">
                    ${avatarHtml}
                    <div>
                        <h4 style="font-size:1rem; margin-bottom:2px;">${t.name}</h4>
                        <p style="color:#666; font-size:0.85rem">${t.department || 'General'}</p>
                    </div>
                </div>
                <div class="btn-edit-icon"><i class="fa-solid fa-pen"></i></div>
            </div>`;
            list.innerHTML += html;
        });
    } catch (e) { console.error(e); }
}

// ===================================
// D. EDIT TEACHER
// ===================================
window.openEdit = async (id) => {
    editOverlay.classList.add('active');
    editNameDisplay.innerText = "Loading...";
    // Reset image to placeholder while loading
    document.getElementById('edit-photo-preview').src = "https://cdn-icons-png.flaticon.com/512/4140/4140048.png";

    try {
        const docSnap = await getDoc(doc(db, "users", id));
        if (docSnap.exists()) {
            const data = docSnap.data();
            // Fill the form
            editNameDisplay.innerText = data.name;
            editIdDisplay.innerText = "ID: #" + id.substring(0,6).toUpperCase();
            editRealId.value = id;
            inpName.value = data.name;
            inpDept.value = data.department || "Mathematics";
            inpSubj.value = data.subject || "";
            inpEmail.value = data.email;
            if (data.photoURL) document.getElementById('edit-photo-preview').src = data.photoURL;
        }
    } catch(e) { alert(e.message); }
}

window.closeAllOverlays = () => {
    editOverlay.classList.remove('active');
    addOverlay.classList.remove('active');
    profileOverlay.classList.remove('active');
    // Also close small modals if open
    document.getElementById('modal-password').style.display='none';
    document.getElementById('modal-language').style.display='none';
}

window.saveTeacher = async () => {
    const id = editRealId.value;
    if(!inpName.value) return alert("Name required");
    try {
        await updateDoc(doc(db, "users", id), {
            name: inpName.value,
            department: inpDept.value,
            subject: inpSubj.value
        });
        alert("Teacher updated!");
        window.closeAllOverlays();
        loadTeachers(); // Refresh list
    } catch(e) { alert(e.message); }
}

// DELETE TEACHER
window.deleteTeacher = async () => {
    const id = editRealId.value;
    if(!id) return alert("Error: No teacher selected.");
    if(!confirm("Delete this teacher?")) return;
    
    try {
        await deleteDoc(doc(db, "users", id));
        alert("Teacher deleted.");
        window.closeAllOverlays();
        loadTeachers();
        loadStats();
    } catch(e) { alert("Error: " + e.message); }
}

// ===================================
// E. ADD NEW TEACHER
// ===================================
window.openAddPage = () => {
    // Clear previous inputs
    addName.value = "";
    addSubj.value = "";
    addEmail.value = "";
    addPhotoInput.value = ""; 
    addPhotoPreview.src = "https://cdn-icons-png.flaticon.com/512/1077/1077114.png"; 
    addOverlay.classList.add('active');
}

window.createNewTeacher = async () => {
    if(!addName.value || !addEmail.value) return alert("Name and Email required");

    const file = addPhotoInput.files[0];
    let photoURL = ""; 

    // Visual feedback on button
    const submitBtn = document.getElementById('btn-create-teacher');
    const originalBtnText = submitBtn.innerHTML;
    submitBtn.innerHTML = "<i class='fa-solid fa-spinner fa-spin'></i> Saving...";
    submitBtn.disabled = true;
    
    try {
        // 1. Upload image if exists
        if(file) {
            const storageRef = ref(storage, `profile_images/${new Date().getTime()}_${file.name}`);
            await uploadBytes(storageRef, file);
            photoURL = await getDownloadURL(storageRef);
        }

        // 2. Create user document in Firestore
        await addDoc(collection(db, "users"), {
            name: addName.value,
            email: addEmail.value,
            department: addDept.value,
            subject: addSubj.value,
            photoURL: photoURL, 
            role: "teacher",
            isApproved: true, // Auto-approve teachers added by admin
            createdAt: new Date().toISOString()
        });

        alert("New Teacher Added!");
        window.closeAllOverlays();
        loadTeachers();
        loadStats();
    } catch(e) { alert("Error: " + e.message); 
    } finally {
        // Reset button state
        submitBtn.innerHTML = originalBtnText;
        submitBtn.disabled = false;
    }
}

// ===================================
// F. BOOKING REQUESTS
// ===================================
async function loadStudentRequests() {
    const list = document.getElementById('student-requests-list');
    list.innerHTML = "<p style='color:#888'>Loading requests...</p>";

    try {
        // Get requests that haven't been touched yet
        const q = query(collection(db, "bookings"), where("status", "==", "pending"));
        const snapshot = await getDocs(q);

        // Update the tab counter
        const pendingTab = document.querySelector('.req-tab.active');
        if(pendingTab) pendingTab.innerText = `Pending (${snapshot.size})`;

        if(snapshot.empty) {
            list.innerHTML = "<p style='color:#666; font-style:italic; padding:20px;'>No pending booking requests.</p>";
            return;
        }

        list.innerHTML = "";

        snapshot.forEach(docSnap => {
            const b = docSnap.data();
            const id = docSnap.id;
            // Generate initials if no image
            const initials = b.studentName ? b.studentName.split(' ').map(n => n[0]).join('').substring(0,2).toUpperCase() : "ST";
            let dateStr = b.bookingDate || "Requested recently";

            const html = `
            <div class="student-card" id="card-${id}">
                <div class="st-header">
                    <div class="st-avatar">${initials}</div>
                    <div class="st-info">
                        <h4>${b.studentName || 'Unknown Student'}</h4>
                        <p>Requesting: ${b.teacherName || 'Teacher'}</p>
                    </div>
                    <div class="st-badge">PENDING</div>
                </div>
                <div class="st-details-box">
                    <div class="det-item"><label>Teacher</label><span>${b.teacherName || 'N/A'}</span></div>
                    <div class="det-item"><label>Requested Date</label><span>${dateStr}</span></div>
                </div>
                <div class="st-actions">
                    <button class="btn-act btn-reject" onclick="rejectBooking('${id}')"><i class="fa-solid fa-xmark"></i> Reject</button>
                    <button class="btn-act btn-approve" onclick="approveBooking('${id}')"><i class="fa-solid fa-check"></i> Approve</button>
                </div>
            </div>`;
            list.innerHTML += html;
        });

    } catch(e) { console.error(e); }
}

window.approveBooking = async(id) => {
    // Optimistic UI: Hide card immediately
    document.getElementById(`card-${id}`).style.display = 'none';
    try {
        await updateDoc(doc(db, "bookings", id), { status: "approved" });
        loadStats();
    } catch(e) { 
        alert("Error: " + e.message);
        // Revert if error
        document.getElementById(`card-${id}`).style.display = 'block';
    }
}

window.rejectBooking = async(id) => {
    if(!confirm("Reject appointment?")) return;
    document.getElementById(`card-${id}`).style.display = 'none';
    try {
        await updateDoc(doc(db, "bookings", id), { status: "rejected" });
        loadStats();
    } catch(e) { 
        alert("Error: " + e.message);
        document.getElementById(`card-${id}`).style.display = 'block';
    }
}

// Simple stats counter for dashboard
async function loadStats() {
    try {
        const u = collection(db,"users");
        // Count Approved Students
        const a = await getDocs(query(u, where("role", "==", "student"), where("isApproved", "==", true)));
        document.getElementById('stat-active').innerText = a.size;
        
        // Count Teachers
        const t = await getDocs(query(u, where("role", "==", "teacher")));
        document.getElementById('stat-teachers').innerText = t.size;
    } catch(e){}
}

window.logout = async () => {
    await signOut(auth);
    window.location.href = "index.html";
};