import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getFirestore, collection, query, where, onSnapshot, doc, updateDoc, getDoc, deleteDoc, orderBy, addDoc, serverTimestamp, limit } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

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

// Initialize services
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- APP STATE MANAGEMENT ---
// Using local variables to store data fetched from Firebase 
// to avoid constant re-fetching when switching tabs.
let currentUser = null;
let currentApptTab = "pending"; // Controls the 'Approve/Cancel' view tabs
let activeChatId = null;
let selectedDate = "24"; 
let selectedTime = "10:00 AM"; 
let badgeCount = 0;

// Data containers for UI rendering
let dashboardData = { stats: { students: 0, hours: 0 }, nextClass: null, pendingApprovals: [] };
let apptData = { pending: [], upcoming: [], history: [] };
let allBookingsRaw = []; // Master list for filtering
let chatPreviews = {}; 

// Default Profile Data (Overwritten by Firestore data if it exists)
let profileInfo = {
    name: "Mr. Alex Johnson",
    role: "Science Department",
    about: "Passionate about making physics accessible to everyone. I specialize in mechanics and thermodynamics and love seeing students succeed. My teaching style focuses on practical applications and problem-solving.",
    avatar: "https://i.pravatar.cc/150?img=12"
};

// --- INITIALIZATION ---
document.addEventListener("DOMContentLoaded", () => {
    // Auth Listener: The entry point for the app logic
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            currentUser = user;
            loadTeacherProfile(user.uid); 
            listenToBookings(user.uid); // Start real-time data sync
            renderDashboardPage();
            initSchedulePage(); 
        } else {
            // Redirect to login if not authenticated
            window.location.href = "index.html"; 
        }
    });
    setupNavigation();
});

// --- REAL-TIME DATA LISTENER ---
// This single function handles ALL booking data updates.
// onSnapshot ensures the UI updates instantly when a student books or cancels.
function listenToBookings(uid) {
    const q = query(collection(db, "bookings"), where("teacherId", "==", uid));
    
    onSnapshot(q, (snapshot) => {
        // Reset local state containers
        apptData = { pending: [], upcoming: [], history: [] };
        dashboardData.pendingApprovals = [];
        allBookingsRaw = [];

        snapshot.forEach((doc) => {
            const data = doc.data();
            const bookingObj = {
                id: doc.id,
                name: data.studentName,
                subject: data.subject || "General",
                date: new Date(data.bookingDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
                time: data.displayTime,
                rawDate: data.bookingDate,
                avatar: "https://cdn-icons-png.flaticon.com/512/3135/3135715.png",
                status: data.status,
                studentId: data.studentId
            };

            allBookingsRaw.push(bookingObj);

            // Categorize booking based on status
            if (data.status === "pending") {
                apptData.pending.push(bookingObj);
                dashboardData.pendingApprovals.push(bookingObj);
            } else if (data.status === "approved") {
                apptData.upcoming.push(bookingObj);
                // If approved, start listening for chat messages for this specific booking
                listenToMessagesForBooking(doc.id); 
            } else if (data.status === "completed" || data.status === "canceled") {
                apptData.history.push(bookingObj);
            }
        });

        // Calculate stats for Dashboard
        dashboardData.stats.students = apptData.upcoming.length + apptData.history.length;
        
        // Find the soonest upcoming class
        if(apptData.upcoming.length > 0) {
            apptData.upcoming.sort((a,b) => new Date(a.rawDate) - new Date(b.rawDate));
            dashboardData.nextClass = apptData.upcoming[0];
        } else {
            dashboardData.nextClass = null;
        }
        
        // Re-render whatever view the user is currently looking at
        refreshActiveView();
    });
}

// Listen for the *latest* message in approved bookings to show previews/badges
function listenToMessagesForBooking(bookingId) {
    const q = query(collection(db, `bookings/${bookingId}/messages`), orderBy("createdAt", "desc"), limit(1));
    onSnapshot(q, (snapshot) => {
        if (!snapshot.empty) {
            const lastMsg = snapshot.docs[0].data();
            chatPreviews[bookingId] = { text: lastMsg.text, time: lastMsg.createdAt, senderId: lastMsg.senderId };
            
            // If new message is NOT from me, and I'm not currently reading this chat, alert me
            if (lastMsg.senderId !== currentUser.uid && activeChatId !== bookingId) {
                incrementBadge();
            }
            
            // Refresh message list UI if we are on that page
            if(document.getElementById("messages-view").classList.contains("active") && activeChatId === null) {
                renderMessagesPage();
            }
        }
    });
}

// --- UI HELPERS (Badges & View Refresh) ---
function incrementBadge() {
    badgeCount++;
    const badge = document.getElementById("msg-badge");
    if(badge) { badge.innerText = `+${badgeCount}`; badge.style.display = "inline-block"; }
}
function clearBadge() {
    badgeCount = 0;
    const badge = document.getElementById("msg-badge");
    if(badge) badge.style.display = "none";
}

function refreshActiveView() {
    if (document.getElementById("dashboard-view").classList.contains("active")) renderDashboardPage();
    if (document.getElementById("appointments-view").classList.contains("active")) renderApprovePage();
    if (document.getElementById("allappointments-view").classList.contains("active")) renderViewAllPage();
    if (document.getElementById("messages-view").classList.contains("active") && !activeChatId) renderMessagesPage();
    if (document.getElementById("profile-view").classList.contains("active")) renderProfilePage();
}

// --- PROFILE MANAGEMENT ---
async function loadTeacherProfile(uid) {
    const docRef = doc(db, "users", uid);
    const docSnap = await getDoc(docRef);
    if(docSnap.exists()) {
        const data = docSnap.data();
        if(data.name) profileInfo.name = data.name;
        if(data.role) profileInfo.role = data.role;
        if(data.about) profileInfo.about = data.about;
        // Update header bubble
        const bubble = document.querySelector('.profile-bubble');
        if(bubble && data.photoURL) bubble.style.backgroundImage = `url('${data.photoURL}')`;
    }
}

// --- BOOKING ACTIONS ---
window.handleAction = async (action, bookingId) => {
    const bookingRef = doc(db, "bookings", bookingId);
    try {
        if (action === "approve") await updateDoc(bookingRef, { status: "approved" });
        else if (action === "cancel") {
            if(confirm("Reject this booking request?")) await updateDoc(bookingRef, { status: "canceled" });
        }
    } catch (e) { alert("Action failed: " + e.message); }
};

window.clearAllAppointments = async () => {
    if(allBookingsRaw.length === 0) return;
    if(!confirm("Are you sure you want to delete ALL appointment history? This action cannot be undone.")) return;
    const deletePromises = allBookingsRaw.map(booking => deleteDoc(doc(db, "bookings", booking.id)));
    try { await Promise.all(deletePromises); alert("All records cleared."); } 
    catch (e) { alert("Error: " + e.message); }
};

window.setApptTab = (tab) => { currentApptTab = tab; renderApprovePage(); };

// --- SPA NAVIGATION LOGIC ---
window.switchView = (viewId, linkId) => {
    // Hide all views & deactivate links
    document.querySelectorAll(".view-section").forEach(el => el.classList.remove("active"));
    document.querySelectorAll(".nav-item").forEach(el => el.classList.remove("active"));
    
    // Show selected view & activate link
    document.getElementById(viewId).classList.add("active");
    if(linkId) document.getElementById(linkId).classList.add("active");

    // Specific logic when entering views (e.g., clearing badges, initializing forms)
    if (viewId === "messages-view") { clearBadge(); activeChatId = null; renderMessagesPage(); } 
    else if (viewId === "dashboard-view") renderDashboardPage();
    else if (viewId === "appointments-view") renderApprovePage();
    else if (viewId === "schedule-view") initSchedulePage(); 
    else if (viewId === "allappointments-view") renderViewAllPage();
    else if (viewId === "profile-view") renderProfilePage();
};

window.logout = async () => {
    if(confirm("Are you sure you want to logout?")) {
        await signOut(auth);
        window.location.href = "index.html";
    }
};

/* --- VIEW: MANUAL SCHEDULE --- */
function initSchedulePage() {
    const container = document.getElementById("schedule-view");
    // Inject HTML for Calendar and Time picker
    container.innerHTML = `<div class="page-header"><i class="fas fa-chevron-left back-arrow" onclick="switchView('dashboard-view', 'link-dashboard')"></i><h2 class="page-title">Schedule Appointments</h2></div><label class="form-label">Student</label><select class="form-select" id="student-select"><option value="">Select a student</option><option value="Prakash">Prakash</option><option value="Manoj">Manoj</option><option value="Sanjay">Sanjay</option></select><label class="form-label">Select Date</label><div class="calendar-wrapper"><div class="cal-header"><i class="fas fa-chevron-left"></i><span>August 2023</span><i class="fas fa-chevron-right"></i></div><div class="cal-grid" id="calendar-grid"></div></div><label class="form-label">Select Time</label><div class="time-grid" id="time-grid"></div><button class="confirm-btn-lg" onclick="window.confirmManualSchedule()">Confirm Schedule</button>`;
    
    // Generate Calendar Grid (Simplified for demo)
    const calGrid = document.getElementById("calendar-grid");
    let calHtml = ['S','M','T','W','T','F','S'].map(d=>`<div class="cal-day-label">${d}</div>`).join("") + `<div></div><div></div>`; 
    for(let i=1; i<=31; i++) {
        const isActive = i.toString() === selectedDate ? 'active' : '';
        calHtml += `<div class="cal-day ${isActive}" onclick="window.selectDate(this, '${i}')">${i}</div>`;
    }
    calGrid.innerHTML = calHtml;

    // Generate Time Slots
    const timeGrid = document.getElementById("time-grid");
    const times = ["09:00 AM", "09:30 AM", "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM", "01:00 PM", "01:30 PM", "02:00 PM", "02:30 PM", "03:00 PM", "03:30 PM", "04:00 PM", "04:30 PM", "05:00 PM"];
    timeGrid.innerHTML = times.map(t => {
        const isActive = t === selectedTime ? 'active' : '';
        return `<div class="time-slot ${isActive}" onclick="window.selectTime(this, '${t}')">${t}</div>`;
    }).join("");
}

// Helpers for manual selection
window.selectDate = (el, date) => { document.querySelectorAll(".cal-day").forEach(d => d.classList.remove("active")); el.classList.add("active"); selectedDate = date; };
window.selectTime = (el, time) => { document.querySelectorAll(".time-slot").forEach(t => t.classList.remove("active")); el.classList.add("active"); selectedTime = time; };

// Add manual booking to Firebase
window.confirmManualSchedule = async () => {
    const studentName = document.getElementById("student-select").value;
    if(!studentName) { alert("Please select a student"); return; }
    try {
        const fullDate = new Date(`2023-08-${selectedDate.padStart(2, '0')}`).toISOString();
        await addDoc(collection(db, "bookings"), {
            studentName: studentName, studentId: "manual_entry_" + Date.now(), teacherId: currentUser.uid,
            subject: "Manual Session", bookingDate: fullDate, displayTime: selectedTime, status: "approved", createdAt: serverTimestamp()
        });
        alert("Appointment Confirmed!"); window.switchView("allappointments-view", "link-all");
    } catch(e) { alert("Error: " + e.message); }
};

/* --- VIEW: VIEW ALL --- */
function renderViewAllPage() {
    const container = document.getElementById("allappointments-view");
    container.innerHTML = `<div class="page-header" style="justify-content:space-between;"><div style="display:flex;align-items:center;gap:15px;"><i class="fas fa-chevron-left back-arrow" onclick="switchView('dashboard-view', 'link-dashboard')"></i><h2 class="page-title">All Appointments</h2></div><button class="btn-clear-all" onclick="window.clearAllAppointments()"><i class="fas fa-trash"></i> Clear All</button></div><div id="view-all-list"></div>`;
    const listContainer = document.getElementById("view-all-list");
    allBookingsRaw.sort((a,b) => new Date(b.rawDate) - new Date(a.rawDate));
    if(allBookingsRaw.length === 0) { listContainer.innerHTML = `<p style="text-align:center; color:#666;">No appointments found.</p>`; return; }
    listContainer.innerHTML = allBookingsRaw.map(item => {
        let badgeColor = item.status === 'approved' ? 'badge-upcoming' : (item.status === 'pending' ? 'badge-pending' : 'badge-canceled');
        return `<div class="va-card"><div class="va-header"><div class="va-avatar-group"><div class="va-initials">${item.name.charAt(0)}</div><div class="va-info"><h3>${item.name}</h3><p>${item.subject}</p></div></div><div class="va-badge ${badgeColor}">${item.status.toUpperCase()}</div></div><div class="va-time"><i class="fas fa-clock"></i> ${item.date} • ${item.time}</div></div>`;
    }).join("");
}

/* --- VIEW: DASHBOARD HOME --- */
function renderDashboardPage() {
    const container = document.getElementById("dashboard-view");
    const d = dashboardData;
    // Featured "Next Class" Card
    const nextClassHTML = d.nextClass ? `<div class="up-next-card"><div class="live-badge">UPCOMING</div><img src="${d.nextClass.avatar}" class="un-avatar"><span class="un-subject">${d.nextClass.subject}</span><span class="un-topic">Student: ${d.nextClass.name}</span><div class="un-footer"><div class="un-time"><i class="far fa-clock"></i> ${d.nextClass.date} • ${d.nextClass.time}</div><button class="join-btn">Open Class</button></div></div>` : `<div class="up-next-card" style="background:#1f362a; color:#8b9e94;"><span class="un-subject">No upcoming classes</span><span class="un-topic">Approve requests to fill your schedule.</span></div>`;
    
    // Pending List
    const pendingHTML = d.pendingApprovals.length === 0 ? '<p style="padding:15px; text-align:center; color:#666;">No pending requests.</p>' : d.pendingApprovals.map((p) => `<div class="pending-item"><div class="avatar-circle"><img src="${p.avatar}" class="pi-avatar"></div><div class="pi-info"><span class="pi-name">${p.name}</span><span class="pi-sub">${p.subject} • ${p.date}</span></div><div class="pi-actions"><button class="circle-btn cb-reject" onclick="window.handleAction('cancel', '${p.id}')"><i class="fas fa-times"></i></button><button class="circle-btn cb-approve" onclick="window.handleAction('approve', '${p.id}')"><i class="fas fa-check"></i></button></div></div>`).join('');
    
    container.innerHTML = `<div class="dash-header"><h1>Welcome, <span style="color:var(--neon-green)">Teacher</span></h1><p>Here's your daily overview.</p></div><div class="stats-row"><div class="stat-card"><div class="stat-icon stat-blue"><i class="fas fa-user"></i></div><span class="stat-val">${d.stats.students}</span><span class="stat-label">Total Classes</span></div><div class="stat-card"><div class="stat-icon stat-green"><i class="fas fa-clock"></i></div><span class="stat-val">${d.pendingApprovals.length}</span><span class="stat-label">Pending Requests</span></div></div><div class="section-label-row"><span class="section-label">Up Next</span></div>${nextClassHTML}<div class="section-label-row"><span class="section-label">Pending Approvals</span><span class="new-badge">${d.pendingApprovals.length} New</span></div><div class="pending-list">${pendingHTML}</div>`;
}

/* --- VIEW: APPROVE / CANCEL --- */
function renderApprovePage() {
    const container = document.getElementById("appointments-view");
    // Render Tabs
    container.innerHTML = `<div class="tabs-container"><button class="tab-btn ${currentApptTab==='pending'?'active':''}" onclick="window.setApptTab('pending')">Pending (${apptData.pending.length})</button><button class="tab-btn ${currentApptTab==='upcoming'?'active':''}" onclick="window.setApptTab('upcoming')">Upcoming</button><button class="tab-btn ${currentApptTab==='history'?'active':''}" onclick="window.setApptTab('history')">History</button></div><div id="cards-list"></div>`;
    
    const list = apptData[currentApptTab];
    const listContainer = document.getElementById("cards-list");
    if (!list || list.length === 0) { listContainer.innerHTML = `<p style="color:#666;text-align:center;margin-top:40px;">No items.</p>`; return; }
    
    // Render List Items
    listContainer.innerHTML = list.map((item) => {
        // Only show Approve/Reject buttons on the pending tab
        const btns = currentApptTab === 'pending' ? `<div class="action-buttons"><button class="btn btn-cancel" onclick="window.handleAction('cancel', '${item.id}')"><i class="fas fa-times"></i> Reject</button><button class="btn btn-approve" onclick="window.handleAction('approve', '${item.id}')"><i class="fas fa-check"></i> Approve</button></div>` : '';
        return `<div class="app-card"><div class="card-top"><div class="avatar-circle"><img src="${item.avatar}"></div><div class="user-info"><span class="user-name">${item.name}</span><span class="user-subject">${item.subject}</span></div><div class="status-badge ${currentApptTab!=='pending'?'confirmed':''}">${item.status.toUpperCase()}</div></div><div class="date-pill"><div class="date-item"><i class="fas fa-calendar"></i> ${item.date}</div><div style="width:1px;height:15px;background:#333;"></div><div class="date-item"><i class="fas fa-clock"></i> ${item.time}</div></div>${btns}</div>`;
    }).join("");
}

/* --- VIEW: MESSAGES & CHAT --- */
function renderMessagesPage() {
    const container = document.getElementById("messages-view");
    
    // Prepare list of people to chat with (Upcoming classes)
    const chatUsers = apptData.upcoming.map(item => {
        const prev = chatPreviews[item.id];
        return { ...item, lastMsgTime: prev ? prev.time : 0, preview: prev ? prev.text : "Tap to chat" };
    }).sort((a,b) => (b.lastMsgTime?.seconds || 0) - (a.lastMsgTime?.seconds || 0));

    // SCENARIO 1: Chat Open (One-on-One)
    if(activeChatId !== null) {
        const booking = allBookingsRaw.find(b => b.id === activeChatId);
        container.innerHTML = `<div class="page-header" style="border-bottom:1px solid #1f362a; padding-bottom:10px;"><i class="fas fa-arrow-left back-arrow" onclick="window.closeChat()"></i><h2 class="page-title" style="margin-left:10px;">${booking ? booking.name : "Student"}</h2></div><div class="chat-container"><div class="chat-body-scroll" id="chat-body-${activeChatId}"></div><div class="chat-input-area"><input type="text" class="chat-input-field" id="chat-input-field" placeholder="Type a message..."><button class="chat-send-btn" onclick="window.sendMessage('${activeChatId}')"><i class="fas fa-paper-plane"></i></button></div></div>`;
        
        // Listen to messages for this specific chat
        const q = query(collection(db, `bookings/${activeChatId}/messages`), orderBy("createdAt", "asc"));
        onSnapshot(q, (snap) => {
            const box = document.getElementById(`chat-body-${activeChatId}`);
            if(!box) return;
            let html = "";
            snap.forEach(d => {
                const m = d.data();
                const type = m.senderId === currentUser.uid ? "msg-outgoing" : "msg-incoming";
                html += `<div class="msg-bubble ${type}">${m.text}</div>`;
            });
            box.innerHTML = html;
            box.scrollTop = box.scrollHeight; // Auto-scroll to bottom
        });
    } 
    // SCENARIO 2: Chat List (Overview)
    else {
        container.innerHTML = `<div class="page-header"><h2 class="page-title">Messages</h2></div><div id="messages-list"></div>`;
        const list = document.getElementById("messages-list");
        if(chatUsers.length === 0) list.innerHTML = `<p style="text-align:center; color:#666; margin-top:30px;">Approve bookings to chat.</p>`;
        else {
            list.innerHTML = chatUsers.map(u => `<div class="msg-card" onclick="window.openChat('${u.id}')"><div class="msg-avatar-container"><img src="${u.avatar}" class="msg-avatar"></div><div class="msg-content"><div class="msg-header"><span class="msg-name">${u.name}</span><span class="msg-status">Online</span></div><div class="msg-subject">${u.subject} (${u.time})</div><div class="msg-preview">${u.preview}</div></div></div>`).join("");
        }
    }
}
window.openChat = (id) => { activeChatId = id; renderMessagesPage(); };
window.closeChat = () => { activeChatId = null; renderMessagesPage(); };
window.sendMessage = async (id) => {
    const txt = document.getElementById("chat-input-field").value;
    if(!txt) return;
    await addDoc(collection(db, `bookings/${id}/messages`), { text: txt, senderId: currentUser.uid, createdAt: serverTimestamp() });
    document.getElementById("chat-input-field").value = "";
};

/* --- VIEW: PROFILE --- */
function renderProfilePage() {
    const container = document.getElementById("profile-view");
    container.innerHTML = `
        <div class="page-header"><h2 class="page-title" style="margin:0 auto;">Profile</h2></div>
        <div class="profile-view-container">
            <div class="profile-avatar-wrapper">
                <img src="${profileInfo.avatar}" class="profile-avatar-lg">
                <div class="edit-badge" onclick="window.renderEditProfile()"><i class="fas fa-pen"></i></div>
            </div>
            <h2 class="profile-name-lg">${profileInfo.name}</h2>
            <div class="profile-role">${profileInfo.role}</div>
            
            <div class="p-stats-grid">
                <div class="p-stat-box"><i class="fas fa-star p-stat-icon"></i><span class="p-stat-val">4.9</span><span class="p-stat-label">Rating</span></div>
                <div class="p-stat-box"><i class="fas fa-users p-stat-icon"></i><span class="p-stat-val">120+</span><span class="p-stat-label">Students</span></div>
                <div class="p-stat-box"><i class="fas fa-check-circle p-stat-icon"></i><span class="p-stat-val">8 Yrs</span><span class="p-stat-label">Exp.</span></div>
            </div>

            <div class="tags-container">
                <span class="tag-pill">Physics</span>
                <span class="tag-pill">Calculus</span>
                <span class="tag-pill">Chemistry</span>
                <span class="tag-pill">Mechanics</span>
            </div>

            <h3 class="section-title" style="text-align:left;">About Me</h3>
            <div class="about-section">
                <p class="about-text">${profileInfo.about}</p>
            </div>

            <h3 class="section-title" style="text-align:left;">Settings</h3>
            <div class="settings-list">
                <div class="settings-item" onclick="window.switchView('schedule-view', 'link-schedule')">
                    <div class="set-left"><div class="set-icon"><i class="fas fa-calendar-alt"></i></div><span class="set-label">Manage Availability</span></div><i class="fas fa-chevron-right set-arrow"></i>
                </div>
                <div class="settings-item" onclick="window.renderEditProfile()">
                    <div class="set-left"><div class="set-icon"><i class="fas fa-user"></i></div><span class="set-label">Personal Information</span></div><i class="fas fa-chevron-right set-arrow"></i>
                </div>
                <div class="settings-item" onclick="alert('Student reviews feature coming soon!')">
                    <div class="set-left"><div class="set-icon"><i class="fas fa-comment-alt"></i></div><span class="set-label">Student Reviews</span></div><i class="fas fa-chevron-right set-arrow"></i>
                </div>
            </div>
        </div>`;
}

// Edit Profile Form Generation
window.renderEditProfile = () => {
    const container = document.getElementById("profile-view");
    container.innerHTML = `
        <div class="page-header"><i class="fas fa-arrow-left back-arrow" onclick="renderProfilePage()"></i><h2 class="page-title">Edit Profile</h2></div>
        <div class="edit-form-wrapper">
            <div class="edit-group"><label class="edit-label">Full Name</label><input type="text" id="edit-name" class="edit-input" value="${profileInfo.name}"></div>
            <div class="edit-group"><label class="edit-label">Role / Department</label><input type="text" id="edit-role" class="edit-input" value="${profileInfo.role}"></div>
            <div class="edit-group"><label class="edit-label">About Me</label><textarea id="edit-about" class="edit-input edit-textarea">${profileInfo.about}</textarea></div>
            <button class="confirm-btn-lg" onclick="window.saveProfileChanges()">Save Changes</button>
            <div class="cancel-link" onclick="renderProfilePage()">Cancel</div>
        </div>`;
};

// Save changes to Firebase and update local UI
window.saveProfileChanges = async () => {
    const name = document.getElementById("edit-name").value;
    const role = document.getElementById("edit-role").value;
    const about = document.getElementById("edit-about").value;

    try {
        const userRef = doc(db, "users", currentUser.uid);
        await updateDoc(userRef, { name: name, role: role, about: about });
        
        // Update local state so we see changes instantly without reload
        profileInfo.name = name;
        profileInfo.role = role;
        profileInfo.about = about;
        
        alert("Profile Updated Successfully!");
        renderProfilePage();
    } catch(e) {
        alert("Error saving profile: " + e.message);
    }
};

// Setup click listeners for the Sidebar
function setupNavigation() {
    const navMap = { "link-dashboard": "dashboard-view", "link-schedule": "schedule-view", "link-approve": "appointments-view", "link-messages": "messages-view", "link-all": "allappointments-view" };
    Object.keys(navMap).forEach(key => {
        const el = document.getElementById(key);
        if(el) el.onclick = () => window.switchView(navMap[key], key);
    });
    document.getElementById("profileBubbleBtn").onclick = () => window.switchView("profile-view", null);
    document.getElementById("logoutBtn").onclick = () => window.logout();
}