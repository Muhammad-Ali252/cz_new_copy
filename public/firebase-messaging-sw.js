importScripts(
  "https://www.gstatic.com/firebasejs/9.0.0/firebase-app-compat.js",
);
importScripts(
  "https://www.gstatic.com/firebasejs/9.0.0/firebase-messaging-compat.js",
);

firebase.initializeApp({
  apiKey: "AIzaSyBrISRQjvK32hHO7IB0AHU-D5vKg-V-C7Q",
  authDomain: "highrollers-3e962.firebaseapp.com",
  projectId: "highrollers-3e962",
  storageBucket: "highrollers-3e962.firebasestorage.app",
  messagingSenderId: "872545066806",
  appId: "1:872545066806:web:d102ec9a1e476d34d9dd97",
  measurementId: "G-5HYZPB158H",
});
const messaging = firebase.messaging();

messaging.onBackgroundMessage(function (payload) {
  // self.registration.showNotification(payload.notification.title, {
  //   body: payload.notification.body,
  //   icon: "https://cmax-banners.pages.dev/assets/hr-logo.png",
  // });
});

// Handle click
self.addEventListener("notificationclick", function (event) {
  event.notification.close();

  event.waitUntil(
    clients.openWindow("/dashboard/home"), // 👈 change route
  );
});
