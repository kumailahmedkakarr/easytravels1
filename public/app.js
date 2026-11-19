/**
 * EasyTravel - Complete Bilingual Frontend Single Page Application (English / Urdu RTL)
 * Bus Booking (Quetta -> Khuzdar -> Karachi) & 2D Car Booking (Corolla GLi, Grande, Fielder)
 */

const API = (function() {
  const p = window.location.pathname;
  if (p.includes('/easytravel/public/')) return '/easytravel/public';
  if (p.includes('/easytravel/')) return '/easytravel';
  return '';
})();

// ============================================================================
// Bilingual Localization Dictionary (English Default & Urdu RTL)
// ============================================================================
const I18N = {
  en: {
    'brand.tagline': 'Travel Easy. Reach Anywhere.',
    'nav.home': 'Home',
    'nav.bus': 'Bus Booking',
    'nav.car': 'Car Booking',
    'nav.findBooking': 'Find Booking',
    'nav.myBookings': 'My Bookings',
    'nav.account': 'My Account',
    'nav.about': 'About',
    'nav.contact': 'Contact',
    'nav.login': 'Login / Account',
    'nav.logout': 'Logout',
    'nav.bookNow': 'Book Now',
    'nav.switchLang': 'اردو میں دیکھیں',

    'hero.badge': 'Quetta · Khuzdar · Karachi · Sukkur',
    'hero.title': 'Travel Easy. <span>Reach Anywhere.</span>',
    'hero.subtitle': 'Book Business Class & Sleeper buses on the Quetta → Khuzdar → Karachi route (7:30 AM & 4:30 PM) or reserve seats in our verified 2D Toyota fleet.',
    'hero.ctaBus': 'Book Bus Seat',
    'hero.ctaCar': 'Book 2D Car',
    'hero.ctaTrack': 'Track Booking',

    'search.from': 'From City',
    'search.to': 'To City',
    'search.anyCity': 'All Cities',
    'search.date': 'Travel Date',
    'search.busType': 'Bus Type',
    'search.anyType': 'All Bus Types',
    'search.departure': 'Departure Time',
    'search.anyTime': 'All Departures',
    'search.submit': 'Search Buses',
    'search.clearData': 'Reset Session',

    'company.partnerTitle': 'Partner Transport Companies',
    'company.partnerSub': 'Select a verified transport operator to browse their buses, onboard facilities, and live seat layouts.',
    'company.exploreAll': 'Browse All Operators →',
    'company.stepTitle': 'Select Transport Company',
    'company.showAll': 'All Companies',

    'bus.typeBusiness': 'Business Class',
    'bus.typeSleeper': 'Sleeper Bus',
    'bus.timeMorning': 'Morning · 7:30 AM',
    'bus.timeEvening': 'Evening · 4:30 PM',
    'bus.sectionTitle': 'Intercity Bus Booking · Multi-Company Fleet',
    'bus.sectionSub': 'Business Class, Executive & Sleeper Coaches across major routes with verified onboard amenities.',
    'bus.viewDepartures': 'Select Bus & Seats →',
    'bus.pageTitle': 'Bus Booking · Select Company & Departure',
    'bus.pageSub': 'Pick your departure route, date, and preferred transport company, then choose your seats on the bus layout.',
    'bus.filterBtn': 'Filter Coaches',
    'bus.scheduledHeading': 'Available Buses & Departures',
    'bus.facilitiesHeading': 'Onboard Bus Facilities',

    'fac.tvTitle': 'LED TV',
    'fac.tvDesc': 'HD onboard entertainment screen for relaxing highway travel.',
    'fac.acTitle': 'Air Conditioning (AC)',
    'fac.acDesc': 'Chilled dual-zone climate control throughout the cabin.',
    'fac.chargeTitle': 'Mobile Charging Ports',
    'fac.chargeDesc': 'Dedicated USB & power charging sockets beside every seat.',
    'fac.mealTitle': 'Meal Service',
    'fac.mealDesc': 'Complimentary refreshment box and clean highway meal stop.',
    'fac.luggageTitle': 'Luggage Facility',
    'fac.luggageDesc': 'Tagged secure lower-deck luggage storage up to 20 kg free.',

    'home.popularTitle': 'Scheduled Coaches & Popular Departures',
    'home.popularSub': 'Choose Morning (7:30 AM) or Evening (4:30 PM) across Business Class and Sleeper Bus coaches.',
    'home.viewAll': 'View All Schedules →',
    'popular.title': 'Quetta ⇄ Khuzdar ⇄ Karachi Bus Schedules',
    'popular.sub': 'Business Class & Sleeper Bus coaches with LED TV, AC, charging ports, meal service, and luggage facility.',
    'common.backHome': '← Back to Home',

    'searchResults.title': 'Choose Transport Company & Bus Departure',
    'searchResults.modify': 'Modify Search',

    'step.1': '1. Search',
    'step.2': '2. Select Seats',
    'step.3': '3. Passenger & Pay',
    'step.4': '4. Confirmation',

    'seats.title': 'Select Your Bus Seats',
    'seats.subtitle': 'Select up to 6 seats. Live seat map blocks booked, reserved, held, and unavailable seats.',
    'seats.back': '← Back',
    'seats.refresh': 'Refresh Seats',
    'seats.timerText': 'Your selected seats are reserved for this checkout session. Complete within 10 minutes.',
    'seats.driverCabin': "Driver's Cabin",
    'seats.door': 'Entry Door',
    'seats.frontOfBus': 'FRONT OF BUS',
    'seats.avail': 'Available',
    'seats.selected': 'Selected',
    'seats.held': 'Held',
    'seats.booked': 'Booked',
    'seats.reserved': 'Reserved',
    'seats.unavailable': 'Unavailable',
    'seats.lowerDeck': 'Lower Deck',
    'seats.upperDeck': 'Upper Deck',
    'seats.allDecks': 'All Decks',
    'seats.summaryTitle': 'Booking Summary',
    'seats.noneSelected': 'No seats selected yet.',
    'seats.proceed': 'Continue to Passenger Details →',

    'summary.operator': 'Coach / Vehicle:',
    'summary.route': 'Route:',
    'summary.time': 'Departure:',
    'summary.date': 'Travel Date:',
    'summary.fare': 'Unit Fare:',
    'summary.seatCount': 'Selected Seats:',
    'summary.seats': 'Seats:',
    'summary.total': 'Total Fare:',
    'summary.grandTotal': 'Grand Total:',

    'checkout.title': 'Passenger & Payment Details',
    'checkout.subtitle': 'Enter passenger information and submit your EasyPaisa or Bank Alfalah payment reference.',
    'checkout.changeSeats': '← Change Seats',
    'checkout.passengerInfo': 'Passenger Information',
    'checkout.fullName': 'Full Name',
    'checkout.selectPayment': 'Select Payment Method (PKR)',
    'checkout.selectPaymentShort': 'Payment Method',
    'checkout.paymentHelp': 'Transfer the total fare to either account below, then submit your transaction reference. Status will be Pending Verification until verified by admin.',
    'checkout.transRefLabel': 'Transaction Reference / Receipt ID',
    'checkout.transRefHint': 'Your booking status will be set to Pending Verification for admin approval.',
    'checkout.submitBooking': 'Submit Booking for Verification',
    'checkout.orderSummary': 'Payment Summary',

    'ticket.bookAnother': '← Book Another Journey',
    'ticket.downloadVerified': 'Download Verified Ticket',
    'ticket.lockedBtn': 'Verification Pending · Download Locked',
    'ticket.headerSub': 'Official Booking Confirmation',
    'ticket.ticketNumber': 'Ticket Number',
    'ticket.bookingRef': 'Booking Reference',
    'ticket.status': 'Booking Status',
    'ticket.passengers': 'Passengers & Seats',
    'ticket.totalAmount': 'Total Fare',
    'ticket.method': 'Payment Method:',
    'ticket.verifyStamp': 'Admin Verification Required',
    'ticket.verificationNotice': 'Payment Verification Notice: Your booking is currently marked as "Pending Verification". Our EasyTravel admin team verifies your EasyPaisa or Bank Alfalah receipt before approving boarding.',

    'car.homeTitle': '2D Car Booking · Corolla GLi, Grande & Fielder',
    'car.homeSub': '4 passengers per vehicle · 1 luggage item per passenger · Departure scheduled when vehicle is fully booked.',
    'car.bookSeatBtn': 'Book Car Seat →',
    'car.pageTitle': '2D Car Booking · Toyota Corolla GLi, Grande & Fielder',
    'car.pageSub': 'Book Front Seat, Back Seat, or Complete Car with transparent PKR fares for Khuzdar and Sukkur routes.',
    'car.departureBanner': 'Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
    'car.luggageBadge': '1 Luggage Item Per Passenger · Max 4 Passengers',
    'car.departureShort': 'Scheduled when full',
    'car.routeKhuzdar': 'Quetta ⇄ Khuzdar',
    'car.routeSukkur': 'Quetta ⇄ Sukkur',
    'car.seatTypeCol': 'Seat Type',
    'car.fareCol': 'Fare',
    'car.frontSeat': 'Front Seat',
    'car.backSeat': 'Back Seat',
    'car.backSeat1': 'Back Left',
    'car.backSeat2': 'Back Middle',
    'car.backSeat3': 'Back Right',
    'car.completeCar': 'Complete Car (All 4 Seats)',
    'car.selectRoute': 'Select Route',
    'car.checkSeatsBtn': 'Check Live Seats',
    'car.modalTitle': 'Book 2D Car Seat',
    'car.cabinTitle': 'Select Seats (Max 4 Passengers)',
    'car.bookCompleteCar': 'Book Complete Car',
    'car.driverLabel': 'Driver (Chauffeur)',
    'car.submitBooking': 'Submit Car Booking for Verification',

    'pay.sectionTitle': 'Payment Methods – Pakistan (PKR)',
    'pay.sectionSub': 'Pay securely via EasyPaisa or Bank Alfalah and submit your transaction reference for admin verification.',
    'pay.easypaisaTitle': 'EasyPaisa Account',
    'pay.alfalahTitle': 'Bank Alfalah Account',
    'pay.accountHolder': 'Account Title: EasyTravel Pakistan',
    'pay.copyBtn': 'Copy Account Number',
    'pay.copyShort': 'Copy No.',
    'pay.copied': 'Copied!',
    'pay.instructionsHeading': 'How Payment & Verification Works',
    'pay.step1': 'Customer selects a bus or 2D car.',
    'pay.step2': 'Customer completes the booking information.',
    'pay.step3': 'Website displays the total fare in PKR.',
    'pay.step4': 'Customer selects EasyPaisa or Bank Alfalah.',
    'pay.step5': 'Customer makes the payment to our account.',
    'pay.step6': 'Customer submits transaction reference or receipt.',
    'pay.step7': 'Booking status becomes Pending Verification.',
    'pay.step8': 'Admin verifies payment and approves or rejects booking.',
    'pay.adminNotice': 'Notice: Submitting a transaction reference sets your booking to "Pending Verification". Tickets are finalized only after EasyTravel admin verifies the payment.',

    'find.title': 'Secure Ticket Access',
    'find.subtitle': 'Access your EasyTravel ticket securely via Customer Login or Phone OTP Verification. Reference numbers alone never expose passenger details.',
    'find.refLabel': 'Booking Reference Number',
    'find.phoneLabel': 'Registered Mobile Number',
    'find.sendOtpBtn': 'Send 6-Digit OTP',
    'find.checkStatusBtn': 'Check Reference Status Only',

    'access.methodALabel': 'Method A · Account Login',
    'access.methodATitle': 'EasyTravel Customer Account',
    'access.methodADesc': 'Sign in to view all bookings owned by your account and download confirmed, payment-verified tickets.',
    'access.methodABtn': 'Sign In / My Bookings →',
    'access.methodBLabel': 'Method B · Phone OTP',
    'access.methodBTitle': 'Booking Reference + Mobile OTP',
    'access.methodBDesc': 'Verify with your booking reference and a 6-digit SMS code sent to your registered mobile number (expires in 5 minutes).',

    'otp.enterTitle': 'Enter 6-Digit Verification Code',
    'otp.codeLabel': '6-Digit OTP Code',
    'otp.verifyBtn': 'Verify OTP & View Ticket',
    'otp.resendBtn': 'Resend OTP',

    'myBookings.title': 'My Bookings',
    'myBookings.subtitle': 'Track payment verification status, view tickets, or manage cancellations.',

    'about.badge': 'About EasyTravel Pakistan',
    'about.title': 'Travel Easy. Reach Anywhere.',
    'about.p1': 'EasyTravel connects Quetta, Khuzdar, Karachi, and Sukkur with comfortable Business Class & Sleeper coaches and dedicated 2D Toyota sedans and wagons.',
    'about.p2': 'Every bus departs on fixed 7:30 AM Morning and 4:30 PM Evening schedules with full onboard amenities (LED TV, AC, charging ports, meal service, luggage compartment), while 2D cars provide flexible seat-by-seat or complete vehicle booking.',

    'contact.title': 'Contact EasyTravel Support',
    'contact.subtitle': 'Our support desk assists passengers across Quetta, Khuzdar, Sukkur, and Karachi.',
    'contact.hqTitle': 'Headquarters & Helpline',
    'contact.hqAddress': 'Zarghoon Road & Saryab Road Terminal, Quetta, Balochistan',
    'contact.routesTitle': 'Operating Terminals',
    'contact.formTitle': 'Send Us a Message',
    'contact.nameLabel': 'Full Name',
    'contact.emailLabel': 'Email Address',
    'contact.msgLabel': 'Message',
    'contact.sendBtn': 'Send Message',

    'auth.modalTitle': 'Customer Account',
    'auth.signIn': 'Sign In',
    'auth.register': 'Register',
    'auth.email': 'Email Address',
    'auth.password': 'Password',
    'auth.passwordMin': 'Password (Min. 8 chars)',
    'auth.fullName': 'Full Name',
    'auth.phone': 'Mobile Phone',
    'auth.cnic': 'CNIC (13 digits)',
    'auth.address': 'Current Address',
    'auth.createAccount': 'Create Account',

    'footer.brandDesc': 'Reliable intercity Business Class & Sleeper buses and verified 2D cars connecting Quetta, Khuzdar, Sukkur, and Karachi.',
    'footer.quickLinks': 'Quick Links',
    'footer.supportHeading': 'Support',
    'footer.contactUs': 'Contact Us',
    'footer.bookingInfo': 'Booking Information',
    'footer.paymentMethods': 'Payment Methods',
    'footer.privacyPolicy': 'Privacy Policy',
    'footer.contactHeading': 'Contact',
    'footer.phoneLabel': 'Phone:',
    'footer.whatsappLabel': 'WhatsApp:',
    'footer.emailLabel': 'Email:',
    'footer.routesLabel': 'Operating Routes:',
    'footer.copyright': '© 2026 EasyTravel. All Rights Reserved.',
    'footer.paymentsBadge': 'PKR Payments: EasyPaisa · Bank Alfalah',

    'status.Pending': 'Pending',
    'status.Payment Pending': 'Payment Pending',
    'status.Pending Verification': 'Pending Verification',
    'status.Confirmed': 'Confirmed',
    'status.Rejected': 'Rejected',
    'status.Cancelled': 'Cancelled',
    'status.Completed': 'Completed',

    'ai.launcher': 'Travel Concierge',
    'ai.title': 'EasyTravel Concierge',
    'ai.sub': 'Live Catalog · Bus Routes, 2D Cars & Fares',
    'ai.welcome': 'Hello! Ask me about bus schedules, transport companies, 2D car fares (Khuzdar & Sukkur), EasyPaisa/Bank Alfalah payment accounts, or OTP ticket verification.',
    'ai.placeholder': 'Ask about routes, fares, 2D cars or EasyPaisa...',
    'ai.send': 'Send',
    'ai.q1': 'Quetta–Karachi Buses',
    'ai.q2': '2D Car Fares',
    'ai.q3': 'Payment & Tickets',
    'ai.p1': 'What bus routes and fares are available from Quetta to Karachi?',
    'ai.p2': 'What are the 2D car fares for Quetta to Khuzdar and Sukkur?',

    'account.menuProfile': 'My Profile',
    'account.menuSettings': 'Account Settings',
    'account.menuSecurity': 'Security & Password',
    'account.signInTitle': 'Sign In or Create Your Account',
    'account.signInDesc': 'Access your EasyTravel profile, update contact details, change your password, and manage your bookings.',
    'account.kicker': 'Passenger Account',
    'account.pageTitle': 'Profile & Account Settings',
    'account.pageSubtitle': 'Manage your personal information, profile photo, security settings, and booking records.',
    'account.refreshBtn': 'Refresh Profile',
    'account.tabOverview': 'Profile Overview',
    'account.tabPersonal': 'Personal & Contact',
    'account.tabAvatar': 'Profile Picture',
    'account.tabSecurity': 'Security & Password',
    'account.tabBookings': 'My Bookings',
    'account.tabNotifications': 'Notifications',
    'account.tabActivity': 'Activity & Delete',
    'account.changePhotoBtn': 'Change Photo',
    'account.editProfileBtn': 'Edit Profile',
    'account.statTotal': 'Total Bookings',
    'account.statUpcoming': 'Upcoming Bookings',
    'account.statCompleted': 'Completed Bookings',
    'account.snapshotTitle': 'Account Details Snapshot',
    'account.snapshotSub': 'Verified passenger registration and contact records',
    'account.viewBookingsBtn': 'View All Bookings',
    'account.personalTitle': 'Personal & Contact Information',
    'account.personalSub': 'Keep your passenger name, mobile number, city, and emergency contact up to date.',
    'account.cityLabel': 'City',
    'account.genderLabel': 'Gender (Optional)',
    'account.dobLabel': 'Date of Birth (Optional)',
    'account.emergencyLabel': 'Emergency Contact (Optional)',
    'account.cancelBtn': 'Cancel',
    'account.saveChangesBtn': 'Save Changes',
    'account.emailSectionTitle': 'Email Address & Verification',
    'account.emailSectionSub': 'Changing your email requires password confirmation and a 6-digit verification code.',
    'account.newEmailLabel': 'New Email Address',
    'account.currentPasswordLabel': 'Current Password',
    'account.sendEmailCodeBtn': 'Send Verification Code',
    'account.verifyCodeLabel': '6-Digit Verification Code',
    'account.confirmEmailBtn': 'Verify & Update Email',
    'account.avatarTitle': 'Profile Picture',
    'account.avatarSub': 'Upload a JPG, PNG, or WebP photo up to 2 MB. Executables and script files are automatically blocked.',
    'account.chooseImageLabel': 'Choose Image (JPG, PNG, WebP · Max 2 MB)',
    'account.savePhotoBtn': 'Save Profile Picture',
    'account.removePhotoBtn': 'Remove Picture',
    'account.securityTitle': 'Change Password',
    'account.securitySub': 'Requires your current password. Changing your password logs out all other active sessions.',
    'account.newPasswordLabel': 'New Password',
    'account.confirmPasswordLabel': 'Confirm New Password',
    'account.updatePasswordBtn': 'Update Password',
    'account.bookingsTitle': 'My Bookings',
    'account.bookingsSub': 'Only bookings linked to your authenticated passenger account are shown here.',
    'account.notifTitle': 'Notification Preferences',
    'account.notifSub': 'Choose how EasyTravel notifies you about ticket confirmations and route alerts.',
    'account.saveNotifsBtn': 'Save Preferences',
    'account.activityTitle': 'Recent Account Activity',
    'account.activitySub': 'Security audit trail for sign-ins, profile edits, and password updates.',
    'account.deleteTitle': 'Delete Account',
    'account.deleteSub': 'Permanently deactivate your customer profile and revoke all active sessions. Existing ticket records are preserved for accounting audits.',
    'account.deleteBtn': 'Delete Account',
    'account.deleteModalTitle': 'Confirm Account Deletion',
    'account.logoutSectionTitle': 'Session & Sign Out',
    'account.logoutSectionSub': 'Sign out from your EasyTravel customer account on this browser.',
    'account.logoutBtn': 'Sign Out of Account',
    'ai.p3': 'How do EasyPaisa, Bank Alfalah payments and ticket verification work?',
    'ai.thinking': 'Checking live catalog...',
  },
  ur: {
    'brand.tagline': 'آسان سفر۔ ہر منزل تک رسائی۔',
    'nav.home': 'ہوم',
    'nav.bus': 'بس بکنگ',
    'nav.car': 'کار بکنگ',
    'nav.findBooking': 'بکنگ تلاش کریں',
    'nav.myBookings': 'میری بکنگز',
    'nav.account': 'میرا اکاؤنٹ',
    'nav.about': 'ہمارے بارے میں',
    'nav.contact': 'رابطہ کریں',
    'nav.login': 'لاگ ان / اکاؤنٹ',
    'nav.logout': 'لاگ آؤٹ',
    'nav.bookNow': 'ابھی بک کریں',
    'nav.switchLang': 'English',

    'hero.badge': 'کوئٹہ · خضدار · کراچی · سکھر',
    'hero.title': 'آسان سفر۔ <span>ہر منزل تک رسائی۔</span>',
    'hero.subtitle': 'کوئٹہ → خضدار → کراچی روٹ پر بزنس کلاس اور سلیپر بسیں (صبح 7:30 اور شام 4:30 بجے) یا تصدیق شدہ ٹویوٹا کار میں اپنی سیٹ بک کریں۔',
    'hero.ctaBus': 'بس سیٹ بک کریں',
    'hero.ctaCar': '2D کار بک کریں',
    'hero.ctaTrack': 'بکنگ چیک کریں',

    'search.from': 'روانگی کا شہر',
    'search.to': 'منزل کا شہر',
    'search.anyCity': 'تمام شہر',
    'search.date': 'سفر کی تاریخ',
    'search.busType': 'بس کی قسم',
    'search.anyType': 'تمام بسیں',
    'search.departure': 'روانگی کا وقت',
    'search.anyTime': 'تمام اوقات',
    'search.submit': 'بسیں تلاش کریں',
    'search.clearData': 'سیشن ری سیٹ کریں',

    'company.partnerTitle': 'پارٹنر ٹرانسپورٹ کمپنیاں',
    'company.partnerSub': 'بسیں، دستیاب سہولیات اور لائیو سیٹ نقشہ دیکھنے کے لیے اپنی پسندیدہ ٹرانسپورٹ کمپنی منتخب کریں۔',
    'company.exploreAll': 'تمام کمپنیاں دیکھیں ←',
    'company.stepTitle': 'ٹرانسپورٹ کمپنی منتخب کریں',
    'company.showAll': 'تمام کمپنیاں',

    'bus.typeBusiness': 'بزنس کلاس',
    'bus.typeSleeper': 'سلیپر بس',
    'bus.timeMorning': 'صبح · 7:30 AM',
    'bus.timeEvening': 'شام · 4:30 PM',
    'bus.sectionTitle': 'انٹرسٹی بس بکنگ · ملٹی کمپنی فلیٹ',
    'bus.sectionSub': 'بزنس کلاس، ایگزیکٹو اور سلیپر کوچز جدید سہولیات کے ساتھ۔',
    'bus.viewDepartures': 'بس اور سیٹ منتخب کریں ←',
    'bus.pageTitle': 'بس بکنگ · کمپنی اور روانگی منتخب کریں',
    'bus.pageSub': 'اپنا روٹ، تاریخ اور ٹرانسپورٹ کمپنی منتخب کریں، پھر بس کے نقشے پر سیٹ چنیں۔',
    'bus.filterBtn': 'فلٹر کریں',
    'bus.scheduledHeading': 'دستیاب بسیں اور روانگی',
    'bus.facilitiesHeading': 'بس میں دستیاب سہولیات',

    'fac.tvTitle': 'ایل ای ڈی ٹی وی',
    'fac.tvDesc': 'سفر کے دوران تفریح کے لیے ایچ ڈی اسکرین کی سہولت۔',
    'fac.acTitle': 'ایئر کنڈیشننگ (AC)',
    'fac.acDesc': 'پورے سفر کے دوران ٹھنڈا اور آرام دہ ماحول۔',
    'fac.chargeTitle': 'موبائل چارجنگ پورٹس',
    'fac.chargeDesc': 'ہر سیٹ کے ساتھ یو ایس بی اور موبائل چارجنگ ساکٹ۔',
    'fac.mealTitle': 'کھانے کی سروس',
    'fac.mealDesc': 'تازہ ناشتہ / کھانے اور معیاری ہائی وے اسٹاپ کی سہولت۔',
    'fac.luggageTitle': 'سامان کی سہولت',
    'fac.luggageDesc': '20 کلوگرام تک مفت اور محفوظ سامان کی گنجائش۔',

    'home.popularTitle': 'شیڈول شدہ کوچز اور مقبول روٹس',
    'home.popularSub': 'بزنس کلاس اور سلیپر بسوں میں صبح 7:30 یا شام 4:30 کا انتخاب کریں۔',
    'home.viewAll': 'تمام شیڈول دیکھیں ←',
    'popular.title': 'کوئٹہ ⇄ خضدار ⇄ کراچی بس شیڈول',
    'popular.sub': 'ایل ای ڈی ٹی وی، اے سی، موبائل چارجنگ، کھانے اور سامان کی سہولت کے ساتھ۔',
    'common.backHome': 'ہوم پر واپس جائیں ←',

    'searchResults.title': 'ٹرانسپورٹ کمپنی اور بس روانگی منتخب کریں',
    'searchResults.modify': 'تلاش تبدیل کریں',

    'step.1': '1. تلاش',
    'step.2': '2. سیٹ منتخب کریں',
    'step.3': '3. مسافر اور ادائیگی',
    'step.4': '4. تصدیق',

    'seats.title': 'اپنی بس سیٹ منتخب کریں',
    'seats.subtitle': 'زیادہ سے زیادہ 6 سیٹیں منتخب کریں۔ بک شدہ، ریزرو اور بند سیٹیں خودکار طور پر بلاک ہیں۔',
    'seats.back': 'واپس ←',
    'seats.refresh': 'سیٹیں تازہ کریں',
    'seats.timerText': 'آپ کی منتخب سیٹیں محفوظ ہیں۔ براہ کرم 10 منٹ میں بکنگ مکمل کریں۔',
    'seats.driverCabin': 'ڈرائیور کیبن',
    'seats.door': 'داخلی دروازہ',
    'seats.frontOfBus': 'بس کا اگلا حصہ',
    'seats.avail': 'دستیاب',
    'seats.selected': 'منتخب کردہ',
    'seats.held': 'عارضی محفوظ',
    'seats.booked': 'بک شدہ',
    'seats.reserved': 'ریزرو',
    'seats.unavailable': 'بند / مرمت',
    'seats.lowerDeck': 'نچلا ڈیک',
    'seats.upperDeck': 'اوپری ڈیک',
    'seats.allDecks': 'دونوں ڈیک',
    'seats.summaryTitle': 'بکنگ کا خلاصہ',
    'seats.noneSelected': 'ابھی کوئی سیٹ منتخب نہیں کی گئی۔',
    'seats.proceed': 'مسافر کی تفصیلات درج کریں ←',

    'summary.operator': 'گاڑی / کمپنی:',
    'summary.route': 'روٹ:',
    'summary.time': 'روانگی:',
    'summary.date': 'سفر کی تاریخ:',
    'summary.fare': 'فی سیٹ کرایہ:',
    'summary.seatCount': 'منتخب سیٹیں:',
    'summary.seats': 'سیٹیں:',
    'summary.total': 'کل کرایہ:',
    'summary.grandTotal': 'کل رقم:',

    'checkout.title': 'مسافر کی معلومات اور ادائیگی',
    'checkout.subtitle': 'مسافر کا نام و شناختی کارڈ درج کریں اور ایزی پیسہ یا بینک الفلاح ٹرانزیکشن ریفرنس جمع کروائیں۔',
    'checkout.changeSeats': 'سیٹ تبدیل کریں ←',
    'checkout.passengerInfo': 'مسافر کی معلومات',
    'checkout.fullName': 'مکمل نام',
    'checkout.selectPayment': 'ادائیگی کا طریقہ منتخب کریں (PKR)',
    'checkout.selectPaymentShort': 'ادائیگی کا طریقہ',
    'checkout.paymentHelp': 'نیچے دیے گئے اکاؤنٹ پر کرایہ منتقل کریں اور ٹرانزیکشن آئی ڈی درج کریں۔ ایڈمن کی تصدیق تک اسٹیٹس "تصدیق کے زیر التواء" رہے گا۔',
    'checkout.transRefLabel': 'ٹرانزیکشن ریفرنس / رسید نمبر',
    'checkout.transRefHint': 'ادائیگی کے بعد ایڈمن تصدیق کرے گا اور پھر ٹکٹ منظور ہوگا۔',
    'checkout.submitBooking': 'تصدیق کے لیے بکنگ جمع کروائیں',
    'checkout.orderSummary': 'ادائیگی کا خلاصہ',

    'ticket.bookAnother': 'نیا سفر بک کریں ←',
    'ticket.downloadVerified': 'تصدیق شدہ ٹکٹ ڈاؤن لوڈ کریں',
    'ticket.lockedBtn': 'تصدیق زیر التواء · ڈاؤن لوڈ بند ہے',
    'ticket.headerSub': 'سرکاری بکنگ کنفرمیشن',
    'ticket.ticketNumber': 'ٹکٹ نمبر',
    'ticket.bookingRef': 'بکنگ ریفرنس',
    'ticket.status': 'بکنگ کی صورتحال',
    'ticket.passengers': 'مسافر اور سیٹیں',
    'ticket.totalAmount': 'کل کرایہ',
    'ticket.method': 'ادائیگی کا طریقہ:',
    'ticket.verifyStamp': 'ایڈمن تصدیق درکار ہے',
    'ticket.verificationNotice': 'ادائیگی کی تصدیق کا نوٹس: آپ کی بکنگ اس وقت "تصدیق کے زیر التواء" ہے۔ ہماری ٹیم آپ کی ایزی پیسہ یا بینک الفلاح رسید کی جانچ کے بعد ٹکٹ کی منظوری دے گی۔',

    'car.homeTitle': '2D کار بکنگ · ٹویوٹا کرولا GLi، گرانڈی اور فیلڈر',
    'car.homeSub': '4 مسافروں کی گنجائش · فی مسافر 1 سامان · گاڑی مکمل بک ہونے پر روانگی شیڈول ہوگی۔',
    'car.bookSeatBtn': 'کار سیٹ بک کریں ←',
    'car.pageTitle': '2D کار بکنگ · ٹویوٹا کرولا GLi، گرانڈی اور فیلڈر',
    'car.pageSub': 'خضدار اور سکھر روٹس کے لیے فرنٹ سیٹ، بیک سیٹ یا مکمل کار واضح PKR کرایوں کے ساتھ بک کریں۔',
    'car.departureBanner': 'روانگی کا وقت مقرر نہیں ہے۔ گاڑی مکمل بک ہونے پر سفر کا وقت طے کیا جائے گا۔',
    'car.luggageBadge': 'فی مسافر ایک سامان · زیادہ سے زیادہ 4 مسافر',
    'car.departureShort': 'گاڑی بھرنے پر روانگی',
    'car.routeKhuzdar': 'کوئٹہ ⇄ خضدار',
    'car.routeSukkur': 'کوئٹہ ⇄ سکھر',
    'car.seatTypeCol': 'سیٹ کی قسم',
    'car.fareCol': 'کرایہ',
    'car.frontSeat': 'فرنٹ سیٹ',
    'car.backSeat': 'بیک سیٹ',
    'car.backSeat1': 'بیک بائیں',
    'car.backSeat2': 'بیک درمیان',
    'car.backSeat3': 'بیک دائیں',
    'car.completeCar': 'مکمل کار (تمام 4 سیٹیں)',
    'car.selectRoute': 'روٹ منتخب کریں',
    'car.checkSeatsBtn': 'دستیاب سیٹیں چیک کریں',
    'car.modalTitle': '2D کار سیٹ بک کریں',
    'car.cabinTitle': 'سیٹیں منتخب کریں (زیادہ سے زیادہ 4 مسافر)',
    'car.bookCompleteCar': 'مکمل کار بک کریں',
    'car.driverLabel': 'ڈرائیور',
    'car.submitBooking': 'تصدیق کے لیے کار بکنگ جمع کروائیں',

    'pay.sectionTitle': 'ادائیگی کے طریقے – پاکستان (PKR)',
    'pay.sectionSub': 'ایزی پیسہ یا بینک الفلاح کے ذریعے ادائیگی کریں اور تصدیق کے لیے ٹرانزیکشن ریفرنس جمع کروائیں۔',
    'pay.easypaisaTitle': 'ایزی پیسہ اکاؤنٹ',
    'pay.alfalahTitle': 'بینک الفلاح اکاؤنٹ',
    'pay.accountHolder': 'اکاؤنٹ ٹائٹل: ایزی ٹریول پاکستان',
    'pay.copyBtn': 'اکاؤنٹ نمبر کاپی کریں',
    'pay.copyShort': 'نمبر کاپی',
    'pay.copied': 'کاپی ہو گیا!',
    'pay.instructionsHeading': 'ادائیگی اور تصدیق کا طریقہ کار',
    'pay.step1': 'مسافر بس یا 2D کار کا انتخاب کرتا ہے۔',
    'pay.step2': 'مسافر بکنگ کی مکمل معلومات درج کرتا ہے۔',
    'pay.step3': 'ویب سائٹ کل کرایہ پاکستانی روپے (PKR) میں دکھاتی ہے۔',
    'pay.step4': 'مسافر ایزی پیسہ یا بینک الفلاح منتخب کرتا ہے۔',
    'pay.step5': 'مسافر دیے گئے اکاؤنٹ پر ادائیگی کرتا ہے۔',
    'pay.step6': 'مسافر ٹرانزیکشن ریفرنس یا ادائیگی کی رسید جمع کراتا ہے۔',
    'pay.step7': 'بکنگ کی حیثیت "تصدیق کے زیر التواء" ہو جاتی ہے۔',
    'pay.step8': 'ایڈمن ادائیگی کی تصدیق کر کے بکنگ منظور یا مسترد کرتا ہے۔',
    'pay.adminNotice': 'اہم اطلاع: رسید یا ریفرنس جمع کرانے پر بکنگ خودکار طور پر ادا شدہ قرار نہیں دی جاتی بلکہ ایڈمن کی تصدیق کے بعد منظور ہوتی ہے۔',

    'find.title': 'محفوظ ٹکٹ رسائی',
    'find.subtitle': 'کسٹمر لاگ ان یا رجسٹرڈ موبائل نمبر پر OTP تصدیق کے ذریعے اپنا ٹکٹ حاصل کریں۔ صرف ریفرنس نمبر سے مسافر کی نجی معلومات ظاہر نہیں کی جاتیں۔',
    'find.refLabel': 'بکنگ ریفرنس نمبر',
    'find.phoneLabel': 'رجسٹرڈ موبائل نمبر',
    'find.sendOtpBtn': '6 ہندسوں کا OTP بھیجیں',
    'find.checkStatusBtn': 'صرف بکنگ اسٹیٹس چیک کریں',

    'access.methodALabel': 'طریقہ A · اکاؤنٹ لاگ ان',
    'access.methodATitle': 'ایزی ٹریول کسٹمر اکاؤنٹ',
    'access.methodADesc': 'اپنے اکاؤنٹ سے سائن ان کریں اور صرف اپنی تصدیق شدہ بکنگز دیکھیں اور ٹکٹ ڈاؤن لوڈ کریں۔',
    'access.methodABtn': 'سائن ان / میری بکنگز ←',
    'access.methodBLabel': 'طریقہ B · فون OTP تصدیق',
    'access.methodBTitle': 'بکنگ ریفرنس + موبائل OTP',
    'access.methodBDesc': 'اپنے بکنگ ریفرنس اور رجسٹرڈ موبائل نمبر پر موصول 6 ہندسوں کے کوڈ سے تصدیق کریں (میعاد 5 منٹ)۔',

    'otp.enterTitle': '6 ہندسوں کا تصدیقی کوڈ درج کریں',
    'otp.codeLabel': '6 ہندسوں کا OTP کوڈ',
    'otp.verifyBtn': 'OTP تصدیق کریں اور ٹکٹ دیکھیں',
    'otp.resendBtn': 'OTP دوبارہ بھیجیں',

    'myBookings.title': 'میری بکنگز',
    'myBookings.subtitle': 'ادائیگی کی تصدیق، ٹکٹ اور منسوخی کی تفصیلات دیکھیں۔',

    'about.badge': 'ایزی ٹریول پاکستان کے بارے میں',
    'about.title': 'آسان سفر۔ ہر منزل تک رسائی۔',
    'about.p1': 'ایزی ٹریول کوئٹہ، خضدار، کراچی اور سکھر کے درمیان آرام دہ بزنس کلاس و سلیپر بسیں اور ٹویوٹا کار سروس فراہم کرتا ہے۔',
    'about.p2': 'ہماری بسیں روزانہ صبح 7:30 اور شام 4:30 بجے ایل ای ڈی ٹی وی، اے سی، چارجنگ پورٹس، کھانے اور سامان کی سہولت کے ساتھ روانہ ہوتی ہیں۔',

    'contact.title': 'ایزی ٹریول سپورٹ سے رابطہ',
    'contact.subtitle': 'ہماری ٹیم کوئٹہ، خضدار، سکھر اور کراچی میں مسافروں کی رہنمائی کے لیے موجود ہے۔',
    'contact.hqTitle': 'ہیڈ آفس اور ہیلپ لائن',
    'contact.hqAddress': 'زرغون روڈ اور سریاب روڈ ٹرمینل، کوئٹہ، بلوچستان',
    'contact.routesTitle': 'ٹرمینلز',
    'contact.formTitle': 'ہمیں پیغام بھیجیں',
    'contact.nameLabel': 'مکمل نام',
    'contact.emailLabel': 'ای میل ایڈریس',
    'contact.msgLabel': 'پیغام',
    'contact.sendBtn': 'پیغام بھیجیں',

    'auth.modalTitle': 'کسٹمر اکاؤنٹ',
    'auth.signIn': 'سائن ان',
    'auth.register': 'رجسٹر کریں',
    'auth.email': 'ای میل ایڈریس',
    'auth.password': 'پاس ورڈ',
    'auth.passwordMin': 'پاس ورڈ (کم از کم 8 حروف)',
    'auth.fullName': 'مکمل نام',
    'auth.phone': 'موبائل نمبر',
    'auth.cnic': 'شناختی کارڈ نمبر (13 ہندسے)',
    'auth.address': 'موجودہ پتہ',
    'auth.createAccount': 'اکاؤنٹ بنائیں',

    'footer.brandDesc': 'کوئٹہ، خضدار، سکھر اور کراچی کے درمیان بزنس کلاس و سلیپر بسیں اور 2D ٹویوٹا کار سروس۔',
    'footer.quickLinks': 'فوری لنکس',
    'footer.supportHeading': 'سپورٹ',
    'footer.contactUs': 'رابطہ کریں',
    'footer.bookingInfo': 'بکنگ کی معلومات',
    'footer.paymentMethods': 'ادائیگی کے طریقے',
    'footer.privacyPolicy': 'پرائیویسی پالیسی',
    'footer.contactHeading': 'رابطہ',
    'footer.phoneLabel': 'فون:',
    'footer.whatsappLabel': 'واٹس ایپ:',
    'footer.emailLabel': 'ای میل:',
    'footer.routesLabel': 'روٹس:',
    'footer.copyright': '© 2026 ایزی ٹریول۔ جملہ حقوق محفوظ ہیں۔',
    'footer.paymentsBadge': 'ادائیگی: ایزی پیسہ · بینک الفلاح',

    'status.Pending': 'زیر التواء',
    'status.Payment Pending': 'ادائیگی باقی',
    'status.Pending Verification': 'تصدیق کے زیر التواء',
    'status.Confirmed': 'منظور شدہ',
    'status.Rejected': 'مسترد شدہ',
    'status.Cancelled': 'منسوخ شدہ',
    'status.Completed': 'مکمل',

    'ai.launcher': 'سفری معاون',
    'ai.title': 'ایزی ٹریول معاون',
    'ai.sub': 'لائیو کیٹلاگ · بس روٹس، 2D کار اور کرائے',
    'ai.welcome': 'خوش آمدید! مجھ سے بس شیڈول، ٹرانسپورٹ کمپنیوں، 2D کار کرایوں (خضدار اور سکھر)، ایزی پیسہ یا بینک الفلاح ادائیگی اور ٹکٹ تصدیق کے بارے میں پوچھیں۔',
    'ai.placeholder': 'روٹس، کرایہ، کار یا ادائیگی کے بارے میں پوچھیں...',
    'ai.send': 'بھیجیں',
    'ai.q1': 'کوئٹہ–کراچی بسیں',
    'ai.q2': '2D کار کرایہ',
    'ai.q3': 'ادائیگی اور ٹکٹ',
    'ai.p1': 'کوئٹہ سے کراچی کے لیے کون سی بسیں اور کرائے دستیاب ہیں؟',
    'ai.p2': 'خضدار اور سکھر کے لیے 2D کار کا کرایہ کیا ہے؟',
    'ai.p3': 'ایزی پیسہ، بینک الفلاح ادائیگی اور ٹکٹ تصدیق کا طریقہ کیا ہے؟',
    'ai.thinking': 'کیٹلاگ دیکھا جا رہا ہے...',

    'account.menuProfile': 'میرا پروفائل',
    'account.menuSettings': 'اکاؤنٹ سیٹنگز',
    'account.menuSecurity': 'سیکیورٹی اور پاس ورڈ',
    'account.signInTitle': 'اکاؤنٹ منظم کرنے کے لیے سائن ان کریں',
    'account.signInDesc': 'اپنا پروفائل دیکھیں، رابطہ تفصیلات اپ ڈیٹ کریں، پاس ورڈ بدلیں اور بکنگز دیکھیں۔',
    'account.kicker': 'مسافر اکاؤنٹ',
    'account.pageTitle': 'پروفائل اور اکاؤنٹ سیٹنگز',
    'account.pageSubtitle': 'اپنی ذاتی معلومات، تصویر، سیکیورٹی اور بکنگ ریکارڈ منظم کریں۔',
    'account.refreshBtn': 'پروفائل تازہ کریں',
    'account.tabOverview': 'پروفائل خلاصہ',
    'account.tabPersonal': 'ذاتی و رابطہ معلومات',
    'account.tabAvatar': 'پروفائل تصویر',
    'account.tabSecurity': 'سیکیورٹی اور پاس ورڈ',
    'account.tabBookings': 'میری بکنگز',
    'account.tabNotifications': 'اطلاعات کی ترجیحات',
    'account.tabActivity': 'سرگرمی اور اکاؤنٹ حذف',
    'account.changePhotoBtn': 'تصویر بدلیں',
    'account.editProfileBtn': 'پروفائل ترمیم کریں',
    'account.statTotal': 'کل بکنگز',
    'account.statUpcoming': 'آنے والے سفر',
    'account.statCompleted': 'مکمل سفر',
    'account.snapshotTitle': 'اکاؤنٹ تفصیلات',
    'account.snapshotSub': 'تصدیق شدہ مسافر رجسٹریشن اور رابطہ ریکارڈ',
    'account.viewBookingsBtn': 'تمام بکنگز دیکھیں',
    'account.personalTitle': 'ذاتی اور رابطہ معلومات',
    'account.personalSub': 'اپنا نام، موبائل نمبر، شہر اور ہنگامی رابطہ اپ ڈیٹ رکھیں۔',
    'account.cityLabel': 'شہر',
    'account.genderLabel': 'جنس (اختیاری)',
    'account.dobLabel': 'تاریخ پیدائش (اختیاری)',
    'account.emergencyLabel': 'ہنگامی رابطہ نمبر (اختیاری)',
    'account.cancelBtn': 'منسوخ کریں',
    'account.saveChangesBtn': 'تبدیلیاں محفوظ کریں',
    'account.emailSectionTitle': 'ای میل اور تصدیق',
    'account.emailSectionSub': 'ای میل تبدیل کرنے کے لیے موجودہ پاس ورڈ اور 6 ہندسوں کا تصدیقی کوڈ درکار ہے۔',
    'account.newEmailLabel': 'نیا ای میل ایڈریس',
    'account.currentPasswordLabel': 'موجودہ پاس ورڈ',
    'account.sendEmailCodeBtn': 'تصدیقی کوڈ بھیجیں',
    'account.verifyCodeLabel': '6 ہندسوں کا تصدیقی کوڈ',
    'account.confirmEmailBtn': 'ای میل کی تصدیق و اپ ڈیٹ',
    'account.avatarTitle': 'پروفائل تصویر',
    'account.avatarSub': 'JPG، PNG یا WebP تصویر (زیادہ سے زیادہ 2 MB) اپ لوڈ کریں۔',
    'account.chooseImageLabel': 'تصویر منتخب کریں (JPG, PNG, WebP · زیادہ سے زیادہ 2 MB)',
    'account.savePhotoBtn': 'پروفائل تصویر محفوظ کریں',
    'account.removePhotoBtn': 'تصویر ہٹائیں',
    'account.securityTitle': 'پاس ورڈ تبدیل کریں',
    'account.securitySub': 'موجودہ پاس ورڈ درکار ہے۔ تبدیلی کے بعد دیگر سیشنز لاگ آؤٹ ہو جائیں گے۔',
    'account.newPasswordLabel': 'نیا پاس ورڈ',
    'account.confirmPasswordLabel': 'نئے پاس ورڈ کی تصدیق',
    'account.updatePasswordBtn': 'پاس ورڈ اپ ڈیٹ کریں',
    'account.bookingsTitle': 'میری بکنگز',
    'account.bookingsSub': 'یہاں صرف آپ کے اکاؤنٹ سے منسلک بکنگز دکھائی جا رہی ہیں۔',
    'account.notifTitle': 'اطلاعات کی ترجیحات',
    'account.notifSub': 'ٹکٹ تصدیق اور روٹ الرٹس کے لیے ترجیحات منتخب کریں۔',
    'account.saveNotifsBtn': 'ترجیحات محفوظ کریں',
    'account.activityTitle': 'حالیہ اکاؤنٹ سرگرمی',
    'account.activitySub': 'سائن ان، پروفائل ترمیم اور پاس ورڈ تبدیلیوں کا ریکارڈ۔',
    'account.deleteTitle': 'اکاؤنٹ حذف کریں',
    'account.deleteSub': 'اپنا صارف اکاؤنٹ مستقل طور پر غیر فعال کریں اور تمام فعال سیشن ختم کریں۔',
    'account.deleteBtn': 'اکاؤنٹ حذف کریں',
    'account.deleteModalTitle': 'اکاؤنٹ حذف کرنے کی تصدیق',
    'account.logoutSectionTitle': 'سیشن اور لاگ آؤٹ',
    'account.logoutSectionSub': 'اس براؤزر پر اپنے ایزی ٹریول کسٹمر اکاؤنٹ سے سائن آؤٹ کریں۔',
    'account.logoutBtn': 'اکاؤنٹ سے لاگ آؤٹ کریں',
  },
};

// ============================================================================
// State Management
// ============================================================================
const state = {
  lang: localStorage.getItem('et_lang') || 'en',
  token: localStorage.getItem('et_token') || null,
  authenticated: false,
  user: null,
  selectedCompanyId: null,
  companiesCatalog: [],
  busTypesCatalog: [],
  activeDeck: 'all',
  currentSchedule: null,
  seatMap: null,
  selectedSeats: [],
  busIdempotencyKey: null,
  countdownInterval: null,
  countdownSeconds: 600,
  seatPollInterval: null,
  lastBooking: null,
  currentCar: null,
  carSelectedSeats: [], // [1..4]
  carReservedSeats: [], // [1..4]
  otpAccessTokens: {},
  otpChallenge: null,
  otpExpiryInterval: null,
  otpCooldownInterval: null,
  aiHistory: [],
  accountTab: 'overview',
  accountEditing: false,
  accountProfile: null,
  accountStats: null,
  accountBookings: [],
  accountActivity: [],
  pendingAvatarDataUrl: '',
  pendingAvatarFileName: '',
};

try {
  const storedUser = localStorage.getItem('et_user');
  if (storedUser) state.user = JSON.parse(storedUser);
} catch {
  state.user = null;
}

function t(key) {
  const dict = I18N[state.lang] || I18N.en;
  return dict[key] || I18N.en[key] || key;
}

function translateStatus(status) {
  return t(`status.${status}`) || status;
}

function getStatusBadgeClass(status) {
  if (status === 'Confirmed' || status === 'Completed' || status === 'Active') return 'badge-confirmed';
  if (status === 'Rejected' || status === 'Cancelled') return 'badge-cancelled';
  return 'badge-pending';
}

let urduFontsLoaded = false;
function ensureUrduFontLoaded() {
  if (urduFontsLoaded || typeof document === 'undefined') return;
  urduFontsLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;600;700&family=Noto+Sans+Arabic:wght@400;600;700&display=swap';
  document.head.appendChild(link);
}

function applyLanguage(lang, { skipRender = false } = {}) {
  state.lang = lang === 'ur' ? 'ur' : 'en';
  if (state.lang === 'ur') ensureUrduFontLoaded();
  localStorage.setItem('et_lang', state.lang);
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    if (key === 'hero.title') el.innerHTML = val;
    else el.textContent = val;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    el.setAttribute('placeholder', t(key));
  });

  const enLabel = document.getElementById('lang-label-en');
  const urLabel = document.getElementById('lang-label-ur');
  if (enLabel && urLabel) {
    enLabel.classList.toggle('lang-badge-active', state.lang === 'en');
    urLabel.classList.toggle('lang-badge-active', state.lang === 'ur');
  }

  updateAuthUI();
  updateCarModalPricing();
  if (skipRender) return;

  // Re-render current active view data if visible
  const route = (window.location.hash.slice(1) || 'home').split('/')[0];
  if (route === 'home') { loadHomeCompanies(); loadPopularRoutesPreview(); }
  if (route === 'search') executeSearchFromInputs();
  if (route === 'rides') loadUpcomingRides();
  if (route === 'seats' && state.seatMap) { renderSeatCoachHeader(state.seatMap); renderBusGrid(state.seatMap); updateSeatSummary(); }
  if (route === 'cars') loadCars();
  if (route === 'ticket') renderTicketView();
}

// ============================================================================
// Utility Helpers & Notification Manager
// ============================================================================
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatPrice(amount) {
  const num = Number(amount) || 0;
  return 'PKR ' + num.toLocaleString('en-PK');
}

function todayPkClient() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  } catch {
    return new Date().toISOString().split('T')[0];
  }
}

function formatDate(isoOrDateStr) {
  if (!isoOrDateStr) return '';
  const date = new Date(isoOrDateStr);
  if (isNaN(date.getTime())) return String(isoOrDateStr);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(isoOrDateStr) {
  if (!isoOrDateStr) return '';
  const date = new Date(isoOrDateStr);
  if (isNaN(date.getTime())) return String(isoOrDateStr);
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
}

const Notify = {
  recentMessages: new Map(),
  maxVisible: 3,

  sanitize(msg) {
    if (!msg) return state.lang === 'ur' ? 'خرابی پیش آئی۔ دوبارہ کوشش کریں۔' : 'An unexpected error occurred. Please try again.';
    if (typeof msg !== 'string') {
      msg = msg.message || msg.error || String(msg);
    }
    const lower = msg.toLowerCase();
    if (
      msg.includes('<!DOCTYPE')
      || msg.includes('<html')
      || msg.includes('<?php')
      || /econnrefused|sqlstate|syntax error at or near|pgbouncer|socket hang up|stack/i.test(lower)
      || lower.includes('something went wrong on our side')
    ) {
      return state.lang === 'ur'
        ? 'اس وقت درخواست مکمل نہیں ہو سکی۔ براہ کرم تھوڑی دیر بعد دوبارہ کوشش کریں۔'
        : 'Unable to complete your booking request right now. Please try again shortly.';
    }
    return msg.trim().slice(0, 180);
  },

  show(rawMsg, type = 'error', duration = 4200) {
    const message = this.sanitize(rawMsg);
    const now = Date.now();
    const lastTime = this.recentMessages.get(message);
    if (lastTime && now - lastTime < 3000) return;
    this.recentMessages.set(message, now);

    const container = document.getElementById('toast-container');
    if (!container) return;

    const existing = container.querySelectorAll('.toast');
    if (existing.length >= this.maxVisible) existing[0].remove();

    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : 'toast-success'}`;
    toast.setAttribute('role', 'alert');

    const iconSvg = type === 'error'
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;margin-top:1px;" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;margin-top:1px;" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
    toast.innerHTML = `
      <div style="display: flex; align-items: flex-start; gap: 0.55rem; flex: 1;">
        ${iconSvg}
        <span style="font-size: 0.86rem; font-weight: 600;">${escapeHtml(message)}</span>
      </div>
      <button type="button" aria-label="Dismiss" style="background:none;border:none;cursor:pointer;font-size:1.25rem;color:inherit;opacity:0.65;">&times;</button>
    `;

    toast.querySelector('button').onclick = () => toast.remove();
    container.appendChild(toast);

    setTimeout(() => { if (toast.parentNode) toast.remove(); }, duration);
  },
};

function showToast(message, type = 'error') {
  Notify.show(message, type);
}

function attachCNICMask(inputElement) {
  if (!inputElement || inputElement.dataset.hasCnicMask) return;
  inputElement.dataset.hasCnicMask = 'true';
  inputElement.setAttribute('maxlength', '15');

  inputElement.addEventListener('input', (e) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 13) val = val.substring(0, 13);
    let formatted = '';
    if (val.length > 5) {
      formatted += val.substring(0, 5) + '-';
      if (val.length > 12) formatted += val.substring(5, 12) + '-' + val.substring(12);
      else formatted += val.substring(5);
    } else {
      formatted = val;
    }
    e.target.value = formatted;
  });
}

async function copyAccountNumber(acct, btnEl) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(acct);
    } else {
      const ta = document.createElement('textarea');
      ta.value = acct;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    if (btnEl) {
      const orig = btnEl.textContent;
      btnEl.textContent = t('pay.copied');
      setTimeout(() => { btnEl.textContent = orig; }, 1600);
    }
    showToast(
      state.lang === 'ur' ? `اکاؤنٹ نمبر ${acct} کاپی ہو گیا` : `Account number ${acct} copied to clipboard`,
      'success'
    );
  } catch {
    showToast(state.lang === 'ur' ? 'کاپی کرنے میں مسئلہ آیا' : 'Could not copy account number', 'error');
  }
}

// ============================================================================
// API Client
// ============================================================================
async function apiCall(endpoint, method = 'GET', body = null, requireAuth = false, silent = false, extraHeaders = null) {
  if (requireAuth && !state.token && !state.authenticated) {
    openAuthModal('login');
    throw new Error(state.lang === 'ur' ? 'براہ کرم لاگ ان کریں' : 'Please sign in to proceed');
  }

  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
  if (extraHeaders && typeof extraHeaders === 'object') {
    Object.assign(headers, extraHeaders);
  }

  const options = { method, headers, credentials: 'include' };
  if (body) options.body = JSON.stringify(body);

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const fullUrl = `${API}${cleanEndpoint}`;

  try {
    const res = await fetch(fullUrl, options);
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : await res.text().catch(() => '');

    if (!res.ok) {
      let rawMsg = (data && data.error) ? data.error : (typeof data === 'string' && data && !data.includes('<html') ? data : '');
      if (!rawMsg) {
        if (res.status === 401) rawMsg = state.lang === 'ur' ? 'براہ کرم لاگ ان کریں' : 'Login required to proceed.';
        else if (res.status === 503) rawMsg = state.lang === 'ur' ? 'ڈیٹابیس عارضی طور پر دستیاب نہیں ہے۔ براہ کرم چند سیکنڈ بعد دوبارہ کوشش کریں۔' : 'Database temporarily unavailable. Please try again shortly.';
        else rawMsg = `Request failed (${res.status}). Please try again.`;
      }
      const errorMsg = Notify.sanitize(rawMsg);
      if (!silent) showToast(errorMsg, 'error');
      const err = new Error(errorMsg);
      err.status = res.status;
      err.details = data && typeof data === 'object' && data.details ? data.details : null;
      err.alreadyNotified = !silent;
      throw err;
    }
    return data;
  } catch (err) {
    if (!silent && !err.alreadyNotified) {
      showToast(state.lang === 'ur' ? 'سرور سے رابطہ نہیں ہو سکا۔' : 'Network error or server unreachable.', 'error');
    }
    throw err;
  }
}

const publicApiCache = new Map();
const publicApiInflight = new Map();

async function publicGetCached(endpoint, ttlMs = 30000, force = false) {
  const key = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const now = Date.now();
  if (!force) {
    const hit = publicApiCache.get(key);
    if (hit && hit.expiresAt > now) return hit.data;
    if (publicApiInflight.has(key)) return publicApiInflight.get(key);
  }
  const pending = apiCall(key, 'GET', null, false, true)
    .then((data) => {
      publicApiCache.set(key, { data, expiresAt: Date.now() + ttlMs });
      return data;
    })
    .finally(() => {
      publicApiInflight.delete(key);
    });
  publicApiInflight.set(key, pending);
  return pending;
}

function renderSectionRetryHtml(message, fnCall) {
  const retryLbl = state.lang === 'ur' ? 'دوبارہ کوشش کریں' : 'Retry';
  return `<div class="empty-state" style="grid-column:1/-1;"><p style="margin-bottom:0.75rem;">${escapeHtml(message)}</p><button type="button" onclick="${fnCall}" class="btn btn-secondary btn-sm">${escapeHtml(retryLbl)}</button></div>`;
}

function renderSkeletonGrid(count = 3, withMedia = false) {
  return Array.from({ length: count }, () => `
    <div class="skeleton-card" aria-hidden="true">
      ${withMedia ? '<div class="skeleton" style="height:145px;"></div>' : ''}
      <div class="skeleton" style="height:18px;width:62%;"></div>
      <div class="skeleton" style="height:13px;width:86%;"></div>
      <div class="skeleton" style="height:13px;width:54%;"></div>
    </div>
  `).join('');
}

// ============================================================================
// Navigation & Hash Routing
// ============================================================================
function navigateTo(hash) {
  window.location.hash = hash;
}

function handleRoute() {
  const fullHash = window.location.hash.slice(1) || 'home';
  const [rawRoute, param] = fullHash.split('/');
  const route = rawRoute === 'profile' ? 'account' : rawRoute;

  const mobileNav = document.getElementById('mobile-nav');
  if (mobileNav) mobileNav.classList.remove('open');
  closeAccountMenuDropdown();

  document.querySelectorAll('.nav-link, .mobile-nav-link').forEach((link) => {
    const navKey = link.getAttribute('data-nav');
    link.classList.toggle('active', navKey === route);
  });

  document.querySelectorAll('.spa-view').forEach((sec) => {
    sec.style.display = 'none';
  });

  const targetSec = document.getElementById(`view-${route}`);
  if (targetSec) {
    targetSec.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else {
    const homeSec = document.getElementById('view-home');
    if (homeSec) homeSec.style.display = 'block';
  }

  if (route !== 'seats') {
    stopSeatLiveSync();
  }

  switch (route) {
    case 'home':
      syncPublicCatalog();
      loadHomeCompanies();
      loadPopularRoutesPreview();
      restoreLastSearch();
      break;
    case 'popular':
      loadPopularRoutesFull();
      break;
    case 'search':
      syncPublicCatalog();
      executeSearchFromInputs();
      break;
    case 'rides':
      syncPublicCatalog();
      initRidesFilterDefaults();
      loadUpcomingRides();
      break;
    case 'seats':
      if (param) loadSeatSelection(param);
      else if (state.currentSchedule) loadSeatSelection(state.currentSchedule.schedule_id);
      else navigateTo('rides');
      break;
    case 'payment':
      renderPassengerForm();
      break;
    case 'ticket':
      renderTicketView();
      break;
    case 'cars':
      initCarFilterDefaults();
      loadCars();
      break;
    case 'my-bookings':
      if (!state.token && !state.authenticated) {
        const container = document.getElementById('my-bookings-container');
        if (container) {
          container.innerHTML = `<div class="empty-state"><div class="empty-icon"><svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg></div><h3>${escapeHtml(t('nav.login'))}</h3><p>${escapeHtml(t('myBookings.subtitle'))}</p><button type="button" onclick="openAuthModal('login')" class="btn btn-primary" style="margin-top:0.9rem;">${escapeHtml(t('auth.signIn'))}</button></div>`;
        }
        openAuthModal('login');
      } else {
        loadMyBookings();
      }
      break;
    case 'account':
      loadAccountDashboard(param || state.accountTab || 'overview');
      break;
    default:
      break;
  }
}

window.addEventListener('hashchange', handleRoute);

// ============================================================================
// Auth & Header Profile
// ============================================================================
function getUserInitials(name) {
  const clean = String(name || 'U').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function renderAvatarSlotHtml(user, fallbackName = 'User') {
  const url = user && user.avatarUrl ? String(user.avatarUrl) : '';
  if (url) {
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml((user && user.name) || fallbackName)}">`;
  }
  return escapeHtml(getUserInitials((user && user.name) || fallbackName));
}

function closeAccountMenuDropdown() {
  const trigger = document.getElementById('account-menu-trigger');
  const dropdown = document.getElementById('account-menu-dropdown');
  if (dropdown) {
    dropdown.classList.remove('open');
    dropdown.setAttribute('aria-hidden', 'true');
  }
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function updateAuthUI() {
  const guestBox = document.getElementById('auth-guest');
  const userBox = document.getElementById('auth-logged-in');
  const userDisplay = document.getElementById('user-display-name');
  const headerAvatarSlot = document.getElementById('header-avatar-slot');
  const dropName = document.getElementById('dropdown-user-name');
  const dropEmail = document.getElementById('dropdown-user-email');
  const mobileLoginBtn = document.getElementById('mobile-login-btn');
  const mobileAccountBtn = document.getElementById('mobile-account-btn');

  if (state.user && (state.token || state.authenticated)) {
    const firstName = (state.user.name || 'User').split(' ')[0];
    if (guestBox) guestBox.style.display = 'none';
    if (userBox) userBox.style.display = 'flex';
    if (userDisplay) userDisplay.textContent = firstName;
    if (headerAvatarSlot) headerAvatarSlot.innerHTML = renderAvatarSlotHtml(state.user, 'U');
    if (dropName) dropName.textContent = state.user.name || 'Passenger';
    if (dropEmail) dropEmail.textContent = state.user.email || '';
    if (mobileAccountBtn) {
      mobileAccountBtn.style.display = 'inline-flex';
      mobileAccountBtn.onclick = () => {
        document.getElementById('mobile-nav')?.classList.remove('open');
        navigateTo('account/overview');
      };
    }
    if (mobileLoginBtn) {
      mobileLoginBtn.textContent = `${t('nav.logout')} (${firstName})`;
      mobileLoginBtn.onclick = handleLogout;
    }
  } else {
    closeAccountMenuDropdown();
    if (guestBox) guestBox.style.display = 'block';
    if (userBox) userBox.style.display = 'none';
    if (mobileAccountBtn) mobileAccountBtn.style.display = 'none';
    if (mobileLoginBtn) {
      mobileLoginBtn.textContent = t('nav.login');
      mobileLoginBtn.onclick = () => openAuthModal('login');
    }
  }
}

let authEpoch = 0;

async function verifyCustomerSession() {
  const myEpoch = authEpoch;
  try {
    const res = await apiCall('/api/auth/me', 'GET', null, false, true);
    if (myEpoch !== authEpoch) return;
    if (res && res.authenticated && res.user) {
      state.authenticated = true;
      state.user = res.user;
      localStorage.setItem('et_user', JSON.stringify(res.user));
      updateAuthUI();
      const route = (window.location.hash.slice(1) || '').split('/')[0];
      if (route === 'account' || route === 'profile') {
        loadAccountDashboard(state.accountTab || 'overview');
      }
    }
  } catch (err) {
    if (myEpoch !== authEpoch) return;
    if (err && err.status === 401) {
      clearClientAuthState();
      const route = (window.location.hash.slice(1) || '').split('/')[0];
      if (route === 'account' || route === 'profile') {
        loadAccountDashboard('overview');
      }
    }
  }
}

function clearClientAuthState() {
  state.token = null;
  state.authenticated = false;
  state.user = null;
  state.accountProfile = null;
  state.accountStats = null;
  state.accountBookings = [];
  state.accountActivity = [];
  localStorage.removeItem('et_token');
  localStorage.removeItem('et_user');
  updateAuthUI();
}

function switchAccountAuthTab(tab = 'login') {
  const isLogin = tab !== 'register';
  const tabLogin = document.getElementById('acct-tab-login');
  const tabReg = document.getElementById('acct-tab-register');
  const formLogin = document.getElementById('account-login-form');
  const formReg = document.getElementById('account-register-form');
  if (tabLogin) tabLogin.classList.toggle('active', isLogin);
  if (tabReg) tabReg.classList.toggle('active', !isLogin);
  if (formLogin) formLogin.style.display = isLogin ? 'block' : 'none';
  if (formReg) formReg.style.display = isLogin ? 'none' : 'block';
}

window.openAuthModal = function(tab = 'login') {
  const modal = document.getElementById('auth-modal');
  if (!modal) return;
  modal.classList.add('open');

  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  const formLogin = document.getElementById('login-form');
  const formReg = document.getElementById('register-form');

  if (tab === 'login') {
    tabLogin.classList.add('active');
    tabReg.classList.remove('active');
    formLogin.style.display = 'block';
    formReg.style.display = 'none';
  } else {
    tabReg.classList.add('active');
    tabLogin.classList.remove('active');
    formReg.style.display = 'block';
    formLogin.style.display = 'none';
  }
};

function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal) modal.classList.remove('open');
}

async function handleLogout() {
  authEpoch += 1;
  closeAccountMenuDropdown();
  document.getElementById('mobile-nav')?.classList.remove('open');
  try {
    const headers = {};
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    await fetch(`${API}/api/auth/logout`, { method: 'POST', headers, credentials: 'include' });
  } catch {}
  clearClientAuthState();
  ['login-password', 'reg-password', 'account-login-password', 'account-reg-password'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  showToast(state.lang === 'ur' ? 'آپ لاگ آؤٹ ہو گئے ہیں۔' : 'You have been signed out.', 'success');
  const route = (window.location.hash.slice(1) || '').split('/')[0];
  if (route === 'account' || route === 'profile') {
    switchAccountAuthTab('login');
    loadAccountDashboard('overview');
  } else if (route === 'my-bookings') {
    handleRoute();
  }
}

// ============================================================================
// 1. Search Form & Popular Departures
// ============================================================================
function restoreLastSearch() {
  const searchDateInput = document.getElementById('search-date');
  const today = todayPkClient();
  if (searchDateInput) {
    searchDateInput.min = today;
    if (!searchDateInput.value) searchDateInput.value = today;
  }

  try {
    const saved = localStorage.getItem('et_last_search');
    if (saved) {
      const data = JSON.parse(saved);
      if (data.from) document.getElementById('search-from').value = data.from;
      if (data.to) document.getElementById('search-to').value = data.to;
      if (data.date && data.date >= today) document.getElementById('search-date').value = data.date;
      if (data.category) document.getElementById('search-category').value = data.category;
      if (data.time) document.getElementById('search-time').value = data.time;
    }
  } catch {}
}

function handleSearchFormSubmit(e) {
  e.preventDefault();
  const from = document.getElementById('search-from').value;
  const to = document.getElementById('search-to').value;
  const date = document.getElementById('search-date').value;
  const category = document.getElementById('search-category').value;
  const time = document.getElementById('search-time').value;

  if (from && to && from === to) {
    showToast(state.lang === 'ur' ? 'روانگی اور منزل ایک شہر نہیں ہو سکتے۔' : 'Departure and destination cities cannot match.', 'error');
    return;
  }

  localStorage.setItem('et_last_search', JSON.stringify({ from, to, date, category, time }));
  navigateTo('search');
}

function handleClearSaveData() {
  localStorage.removeItem('et_token');
  localStorage.removeItem('et_user');
  localStorage.removeItem('et_last_search');
  localStorage.removeItem('et_active_booking');
  state.token = null;
  state.authenticated = false;
  state.user = null;
  state.selectedSeats = [];
  state.currentSchedule = null;
  clearSeatTimer();
  updateAuthUI();
  showToast(state.lang === 'ur' ? 'مقامی ڈیٹا صاف کر دیا گیا ہے۔' : 'Session data cleared.', 'success');
  navigateTo('home');
}

// ============================================================================
// Dynamic Catalog & Company Cards Helpers
// ============================================================================
async function syncPublicCatalog() {
  try {
    const [busTypes, routes, companies] = await Promise.all([
      publicGetCached('/api/bus-types').catch(() => []),
      publicGetCached('/api/routes/popular').catch(() => []),
      publicGetCached('/api/companies').catch(() => []),
    ]);

    if (Array.isArray(busTypes) && busTypes.length) {
      state.busTypesCatalog = busTypes;
      ['search-category', 'rides-type'].forEach((selectId) => {
        const sel = document.getElementById(selectId);
        if (!sel) return;
        const current = sel.value || 'Any';
        const existingVals = new Set(Array.from(sel.options).map((o) => o.value.toLowerCase()));
        busTypes.forEach((bt) => {
          if (bt.name && !existingVals.has(bt.name.toLowerCase())) {
            const opt = document.createElement('option');
            opt.value = bt.name;
            opt.textContent = bt.name;
            sel.appendChild(opt);
            existingVals.add(bt.name.toLowerCase());
          }
        });
        if ([...sel.options].some((o) => o.value === current)) sel.value = current;
      });
    }

    const citySet = new Set(['Quetta', 'Khuzdar', 'Karachi', 'Sukkur', 'Lahore', 'Islamabad']);
    (routes || []).forEach((r) => {
      if (r.from) citySet.add(r.from);
      if (r.to) citySet.add(r.to);
      if (Array.isArray(r.stops)) r.stops.forEach((s) => { if (s.cityName) citySet.add(s.cityName); });
    });
    (companies || []).forEach((c) => {
      if (c.cityHeadquarters) citySet.add(c.cityHeadquarters);
    });

    ['search-from', 'search-to', 'rides-from', 'rides-to'].forEach((selectId) => {
      const sel = document.getElementById(selectId);
      if (!sel) return;
      const prev = sel.value;
      const existing = new Set(Array.from(sel.options).map((o) => o.value.toLowerCase()));
      citySet.forEach((city) => {
        if (!existing.has(city.toLowerCase())) {
          const opt = document.createElement('option');
          opt.value = city;
          opt.textContent = city;
          sel.appendChild(opt);
          existing.add(city.toLowerCase());
        }
      });
      if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    });
  } catch {
    // non-fatal catalog sync
  }
}

function getCompanyInitials(name) {
  return String(name || 'ET').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'ET';
}

function renderCompanyCardHtml(company, isSelected, onClickExpr) {
  const facilities = Array.isArray(company.facilities) ? company.facilities.slice(0, 4) : [];
  const fareTxt = company.startingFare ? formatPrice(company.startingFare) : (state.lang === 'ur' ? 'شیڈول دیکھیں' : 'View Fleet');
  const logoHtml = company.logoUrl
    ? `<img loading="lazy" decoding="async" width="52" height="52" src="${escapeHtml(company.logoUrl)}" alt="${escapeHtml(company.name)}" onerror="this.style.display='none'; this.parentElement.textContent='${escapeHtml(getCompanyInitials(company.name))}'">`
    : escapeHtml(getCompanyInitials(company.name));

  return `
    <button type="button" class="company-card ${isSelected ? 'selected' : ''}" onclick="${onClickExpr}">
      <div class="company-card-top">
        <div class="company-logo-frame">${logoHtml}</div>
        <div style="min-width:0; flex:1;">
          <div style="font-size:1.05rem; font-weight:800; color:var(--navy); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(company.name)}</div>
          <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(company.type || 'Bus Service')}${company.cityHeadquarters ? ` · ${escapeHtml(company.cityHeadquarters)}` : ''}</div>
        </div>
        ${isSelected ? '<span class="kicker-label" style="margin:0;color:#065f46;">Selected</span>' : ''}
      </div>
      ${company.description ? `<p style="font-size:0.82rem; color:var(--text-muted); line-height:1.45; margin:0;">${escapeHtml(company.description)}</p>` : ''}
      <div class="facility-mini-list">
        ${facilities.map((f) => `<span class="facility-mini-item">${escapeHtml(state.lang === 'ur' && f.nameUr ? f.nameUr : (f.name || f))}</span>`).join('')}
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:auto; padding-top:0.65rem; border-top:1px solid var(--border); font-size:0.8rem;">
        <span class="text-muted tabular-nums">${Number(company.busesCount || 0)} ${state.lang === 'ur' ? 'بسیں' : 'Buses'} · ${Number(company.schedulesCount || 0)} ${state.lang === 'ur' ? 'روٹس' : 'Trips'}</span>
        <strong class="tabular-nums" style="color:var(--royal);">${company.startingFare ? (state.lang === 'ur' ? `شروع ${fareTxt}` : `From ${fareTxt}`) : fareTxt}</strong>
      </div>
    </button>
  `;
}

async function loadHomeCompanies(forceRefresh = false) {
  const container = document.getElementById('home-companies-grid');
  if (!container) return;
  try {
    const allCompanies = await publicGetCached('/api/companies', 30000, forceRefresh);
    const busCompanies = Array.isArray(allCompanies) ? allCompanies.filter((c) => /bus/i.test(String(c.type || 'Bus Service'))) : [];
    const list = busCompanies.length ? busCompanies : (Array.isArray(allCompanies) ? allCompanies : []);
    state.companiesCatalog = list;
    if (!state.companiesCatalog.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No active transport operators configured yet.</p></div>`;
      return;
    }
    container.innerHTML = state.companiesCatalog.map((c) => renderCompanyCardHtml(c, false, `selectCompanyFromHome('${escapeHtml(c.id)}')`)).join('');
  } catch {
    container.innerHTML = renderSectionRetryHtml(
      state.lang === 'ur' ? 'ٹرانسپورٹ کمپنیاں لوڈ نہیں ہو سکیں۔' : 'Unable to load transport companies right now.',
      'loadHomeCompanies(true)',
    );
  }
}

window.selectCompanyFromHome = function(companyId) {
  state.selectedCompanyId = companyId;
  navigateTo('rides');
};

async function loadPopularRoutesPreview(forceRefresh = false) {
  const container = document.getElementById('home-popular-routes');
  if (!container) return;

  try {
    const routes = await publicGetCached('/api/routes/popular', 30000, forceRefresh);
    const list = (routes || []).slice(0, 4);
    if (!list.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>${escapeHtml(t('bus.sectionSub'))}</p></div>`;
      return;
    }

    container.innerHTML = list.map((r) => renderPopularCard(r)).join('');
  } catch {
    container.innerHTML = renderSectionRetryHtml(
      state.lang === 'ur' ? 'مقبول روٹس لوڈ نہیں ہو سکے۔' : 'Unable to load scheduled routes right now.',
      'loadPopularRoutesPreview(true)',
    );
  }
}

async function loadPopularRoutesFull(forceRefresh = false) {
  const container = document.getElementById('popular-routes-grid');
  if (!container) return;
  container.innerHTML = renderSkeletonGrid(4, true);
  try {
    const routes = await publicGetCached('/api/routes/popular', 30000, forceRefresh);
    container.innerHTML = (routes || []).map((r) => renderPopularCard(r)).join('');
  } catch {
    container.innerHTML = renderSectionRetryHtml(
      state.lang === 'ur' ? 'روٹس لوڈ نہیں ہو سکے۔' : 'Unable to load routes right now.',
      'loadPopularRoutesFull(true)',
    );
  }
}

function renderPopularCard(r) {
  const isSleeper = /sleeper/i.test(String(r.category || ''));
  const imgUrl = isSleeper ? '/assets/images/buses/sleeper-bus.webp' : '/assets/images/buses/business-bus.webp';
  const typeLabel = r.bus_type || r.category || t('bus.typeBusiness');
  const selectLabel = state.lang === 'ur' ? 'سیٹ منتخب کریں' : 'Select Seats';

  return `
    <div class="route-card" onclick="selectPopularRoute('${escapeHtml(r.from)}', '${escapeHtml(r.to)}', '${escapeHtml(r.category || 'Any')}', '${escapeHtml(r.departure_time || 'Any')}', '${escapeHtml(r.companyId || '')}')">
      <img loading="lazy" decoding="async" width="400" height="250" class="route-card-img" src="${escapeHtml(r.image || imgUrl)}" alt="${escapeHtml(r.from)} to ${escapeHtml(r.to)}" onerror="this.onerror=null;this.src='${imgUrl}'">
      <div class="route-card-body">
        <div class="meta-kicker">
          <span class="${isSleeper ? 'sleeper-text' : ''}">${escapeHtml(typeLabel)}</span>
          <span class="sep">·</span>
          <span class="time-text tabular-nums">${escapeHtml(r.departure_time || '07:30 AM')}</span>
        </div>
        <div class="route-cities">
          <span>${escapeHtml(r.from)}</span>
          <span style="color: var(--gold-hover);">→</span>
          ${r.via && r.via !== 'Direct' ? `<span>${escapeHtml(r.via)}</span><span style="color: var(--gold-hover);">→</span>` : ''}
          <span>${escapeHtml(r.to)}</span>
        </div>
        <p class="route-meta">${escapeHtml(r.operator)} · ${escapeHtml(r.layout || 'Standard')}${r.estimatedDuration ? ` · ${escapeHtml(r.estimatedDuration)}` : ''}</p>
        <div class="route-footer">
          <div>
            <span class="price-sub">${state.lang === 'ur' ? 'کرایہ' : 'Ticket Fare'}</span>
            <span class="price-tag tabular-nums">${formatPrice(r.price)}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm">${escapeHtml(selectLabel)}</button>
        </div>
      </div>
    </div>
  `;
}

window.selectPopularRoute = function(from, to, category, time, companyId) {
  const fromEl = document.getElementById('search-from');
  const toEl = document.getElementById('search-to');
  const catEl = document.getElementById('search-category');
  const timeEl = document.getElementById('search-time');
  const dateEl = document.getElementById('search-date');

  if (fromEl) fromEl.value = from;
  if (toEl) toEl.value = to;
  if (catEl && category) catEl.value = category;
  if (timeEl && time) timeEl.value = time;
  if (dateEl && !dateEl.value) dateEl.value = todayPkClient();
  state.selectedCompanyId = companyId || null;

  navigateTo('search');
};

// ============================================================================
// 2. Search Results & Multi-Company Bus Booking Page
// ============================================================================
async function executeSearchFromInputs() {
  const container = document.getElementById('search-results-container');
  const companiesContainer = document.getElementById('search-companies-grid');
  const summaryEl = document.getElementById('search-results-summary');
  if (!container) return;

  const from = document.getElementById('search-from')?.value || 'Quetta';
  const to = document.getElementById('search-to')?.value || 'Karachi';
  const date = document.getElementById('search-date')?.value || todayPkClient();
  const category = document.getElementById('search-category')?.value || 'Any';
  const time = document.getElementById('search-time')?.value || 'Any';

  if (summaryEl) {
    summaryEl.textContent = `${from} → ${to} · ${formatDate(date)}`;
  }

  container.innerHTML = renderSkeletonGrid(2, false);
  if (companiesContainer) companiesContainer.innerHTML = renderSkeletonGrid(2, false);

  try {
    const compParams = new URLSearchParams();
    if (from) compParams.set('from', from);
    if (to) compParams.set('to', to);
    if (date) compParams.set('date', date);
    compParams.set('type', 'Bus Service');

    const companies = await publicGetCached(`/api/companies?${compParams.toString()}`).catch(() => []);
    const listCompanies = Array.isArray(companies) ? companies : [];

    if (state.selectedCompanyId && !listCompanies.some((c) => c.id === state.selectedCompanyId)) {
      state.selectedCompanyId = null;
    }

    if (companiesContainer) {
      if (!listCompanies.length) {
        companiesContainer.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No active transport companies found for ${escapeHtml(from)} → ${escapeHtml(to)}.</p></div>`;
      } else {
        companiesContainer.innerHTML = listCompanies.map((c) => renderCompanyCardHtml(c, state.selectedCompanyId === c.id, `selectSearchCompany('${escapeHtml(c.id)}')`)).join('');
      }
    }

    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (date) params.set('date', date);
    if (category) params.set('category', category);
    if (time) params.set('time', time);
    if (state.selectedCompanyId) params.set('companyId', state.selectedCompanyId);

    const trips = await apiCall(`/api/trips/search?${params.toString()}`);
    if (!trips || !trips.length) {
      container.innerHTML = `<div class="empty-state"><div class="empty-icon"><svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M3 10h18"/><circle cx="7.5" cy="18" r="1.5"/><circle cx="16.5" cy="18" r="1.5"/></svg></div><h3>No Coaches Available</h3><button type="button" onclick="clearSearchCompanyFilter()" class="btn btn-secondary" style="margin-top:0.85rem;">${escapeHtml(t('company.showAll'))}</button></div>`;
      return;
    }

    container.innerHTML = trips.map((trip) => renderTripCardHtml(trip, date)).join('');
  } catch {
    container.innerHTML = renderSectionRetryHtml(
      state.lang === 'ur' ? 'شیڈول لوڈ نہیں ہو سکے۔' : 'Unable to load schedules right now.',
      'executeSearchFromInputs()',
    );
  }
}

window.selectSearchCompany = function(companyId) {
  state.selectedCompanyId = state.selectedCompanyId === companyId ? null : companyId;
  executeSearchFromInputs();
};

window.clearSearchCompanyFilter = function() {
  state.selectedCompanyId = null;
  executeSearchFromInputs();
};

function initRidesFilterDefaults() {
  const ridesDate = document.getElementById('rides-date');
  const today = todayPkClient();
  if (ridesDate) {
    ridesDate.min = today;
    if (!ridesDate.value) ridesDate.value = today;
  }
}

async function loadUpcomingRides() {
  const tripsContainer = document.getElementById('upcoming-trips-list');
  const companiesContainer = document.getElementById('rides-companies-grid');
  if (!tripsContainer) return;

  const from = document.getElementById('rides-from')?.value || '';
  const to = document.getElementById('rides-to')?.value || '';
  const date = document.getElementById('rides-date')?.value || todayPkClient();
  const category = document.getElementById('rides-type')?.value || 'Any';
  const time = document.getElementById('rides-time')?.value || 'Any';

  tripsContainer.innerHTML = renderSkeletonGrid(2, false);

  try {
    const compParams = new URLSearchParams();
    if (from) compParams.set('from', from);
    if (to) compParams.set('to', to);
    if (date) compParams.set('date', date);
    compParams.set('type', 'Bus Service');
    const companies = await publicGetCached(`/api/companies?${compParams.toString()}`).catch(() => []);
    const listCompanies = Array.isArray(companies) ? companies : [];

    if (companiesContainer) {
      if (!listCompanies.length) {
        companiesContainer.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>No active bus operators match these filters.</p></div>`;
      } else {
        companiesContainer.innerHTML = listCompanies.map((c) => renderCompanyCardHtml(c, state.selectedCompanyId === c.id, `selectRidesCompany('${escapeHtml(c.id)}')`)).join('');
      }
    }

    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (date) params.set('date', date);
    if (category && category !== 'Any') params.set('category', category);
    if (time && time !== 'Any') params.set('time', time);
    if (state.selectedCompanyId) params.set('companyId', state.selectedCompanyId);

    const trips = await apiCall(`/api/trips/search?${params.toString()}`, 'GET', null, false, true);
    const list = trips || [];

    if (!list.length) {
      tripsContainer.innerHTML = '<div class="empty-state"><h3>No matching departures</h3></div>';
      return;
    }

    tripsContainer.innerHTML = list.map((trip) => renderTripCardHtml(trip, date)).join('');
  } catch {
    tripsContainer.innerHTML = renderSectionRetryHtml(
      state.lang === 'ur' ? 'بسیں لوڈ نہیں ہو سکیں۔' : 'Unable to load coaches right now.',
      'loadUpcomingRides()',
    );
  }
}

window.selectRidesCompany = function(companyId) {
  state.selectedCompanyId = state.selectedCompanyId === companyId ? null : companyId;
  loadUpcomingRides();
};

function renderTripCardHtml(trip, travelDate) {
  const isSleeper = /sleeper/i.test(String(trip.category || ''));
  const typeLabel = trip.bus_type || trip.category || t('bus.typeBusiness');
  const availLabel = state.lang === 'ur' ? `${trip.seats_available} سیٹیں دستیاب` : `${trip.seats_available} Seats Available`;
  const fareLabel = state.lang === 'ur' ? 'ٹکٹ کرایہ' : 'Ticket Fare';
  const btnText = state.lang === 'ur' ? 'سیٹ منتخب کریں ←' : 'Select Seats →';
  const compName = trip.company_name || trip.operator;
  const logoHtml = trip.company_logo
    ? `<div class="company-logo-frame" style="width:38px;height:38px;border-radius:9px;"><img loading="lazy" decoding="async" width="38" height="38" src="${escapeHtml(trip.company_logo)}" alt="${escapeHtml(compName)}" onerror="this.style.display='none';this.parentElement.textContent='${escapeHtml(getCompanyInitials(compName))}'"></div>`
    : `<div class="company-logo-frame" style="width:38px;height:38px;border-radius:9px;font-size:0.8rem;">${escapeHtml(getCompanyInitials(compName))}</div>`;

  const stopsHtml = Array.isArray(trip.stops) && trip.stops.length > 0
    ? trip.stops.map((st, idx) => `<span class="stop-chip">${escapeHtml(st.cityName)}</span>${idx < trip.stops.length - 1 ? '<span style="color:var(--gold-hover);font-weight:800;">→</span>' : ''}`).join('')
    : `<span class="stop-chip">${escapeHtml(trip.from_city)}</span><span style="color:var(--gold-hover);font-weight:800;">→</span>${trip.via && trip.via !== 'Direct' ? `<span class="stop-chip">${escapeHtml(trip.via)}</span><span style="color:var(--gold-hover);font-weight:800;">→</span>` : ''}<span class="stop-chip">${escapeHtml(trip.to_city)}</span>`;

  const facilitiesHtml = Array.isArray(trip.facilities)
    ? trip.facilities.slice(0, 5).map((f) => `<span class="facility-mini-item">${escapeHtml(state.lang === 'ur' && f.nameUr ? f.nameUr : (f.name || f))}</span>`).join('')
    : '';

  return `
    <div class="trip-card">
      <div>
        <div class="trip-operator">
          ${logoHtml}
          <div>
            <div style="display:flex; flex-wrap:wrap; align-items:baseline; gap:0.4rem;">
              <span class="trip-operator-name">${escapeHtml(compName)}</span>
              <span class="trip-bus-name">· ${escapeHtml(trip.bus_name || '')}${trip.bus_model ? ` (${escapeHtml(trip.bus_model)})` : ''}</span>
            </div>
            <div class="meta-kicker" style="margin-bottom:0;margin-top:0.15rem;">
              <span class="${isSleeper ? 'sleeper-text' : ''}">${escapeHtml(typeLabel)}</span>
              <span class="sep">·</span>
              <span class="time-text">${escapeHtml(trip.seat_layout || '2x2')}</span>
              ${trip.registration_number ? `<span class="sep">·</span><span class="time-text">${escapeHtml(trip.registration_number)}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="trip-stopover-trail">
          ${stopsHtml}
          ${trip.distance_km ? `<span style="margin-left:0.35rem; font-size:0.75rem;" class="tabular-nums">(${Number(trip.distance_km)} km${trip.estimated_duration ? ` · ${escapeHtml(trip.estimated_duration)}` : ''})</span>` : ''}
        </div>
        <div class="trip-timeline">
          <div class="time-box">
            <h4>${escapeHtml(trip.departure_time)}</h4>
            <div class="terminal-name">${escapeHtml(trip.from_terminal || trip.from_city)}</div>
          </div>
          <div class="trip-duration-indicator">
            <span style="font-size: 0.72rem; color: var(--text-muted); font-weight: 700;">${escapeHtml(trip.estimated_duration || (trip.via ? `via ${trip.via}` : 'Express'))}</span>
            <div class="trip-line"></div>
          </div>
          <div class="time-box">
            <h4>${escapeHtml(trip.arrival_time)}</h4>
            <div class="terminal-name">${escapeHtml(trip.to_terminal || trip.to_city)}</div>
          </div>
        </div>
        ${facilitiesHtml ? `<div class="facility-mini-list">${facilitiesHtml}</div>` : ''}
      </div>

      <div class="trip-card-right">
        <span class="seats-avail-badge tabular-nums"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18v-6a5 5 0 0 1 10 0v6"/><path d="M5 10v8h14v-8"/><path d="M4 21h16"/></svg> ${escapeHtml(availLabel)}</span>
        <div>
          <span class="price-sub">${escapeHtml(fareLabel)}</span>
          <div class="tabular-nums" style="font-size: 1.4rem; font-weight: 800; color: var(--royal);">${formatPrice(trip.ticket_price)}</div>
        </div>
        <button type="button" class="btn btn-primary" onclick="initiateSeatSelection('${escapeHtml(trip.schedule_id)}', '${escapeHtml(travelDate || '')}')">
          ${escapeHtml(btnText)}
        </button>
      </div>
    </div>
  `;
}

window.initiateSeatSelection = function(scheduleId, travelDate) {
  if (travelDate) {
    const searchDateEl = document.getElementById('search-date');
    if (searchDateEl) searchDateEl.value = travelDate;
  }
  state.selectedSeats = [];
  state.activeDeck = 'all';
  clearSeatTimer();
  navigateTo(`seats/${scheduleId}`);
};

// ============================================================================
// 3. Bus Seat Selection (Dynamic Layout Builder Sync + Real-Time Refresh)
// ============================================================================
function stopSeatLiveSync() {
  if (state.seatPollInterval) {
    clearInterval(state.seatPollInterval);
    state.seatPollInterval = null;
  }
}

function startSeatLiveSync(scheduleId) {
  stopSeatLiveSync();
  state.seatPollInterval = setInterval(() => {
    const route = (window.location.hash.slice(1) || '').split('/')[0];
    if (route === 'seats' && !document.hidden) {
      loadSeatSelection(scheduleId, true);
    } else if (route !== 'seats') {
      stopSeatLiveSync();
    }
  }, 5000);
}

async function loadSeatSelection(scheduleId, silentRefresh = false) {
  const gridContainer = document.getElementById('bus-grid-container');
  if (!gridContainer) return;

  if (!silentRefresh) {
    gridContainer.innerHTML = '<div class="spinner"></div>';
  }
  const selectedDate = document.getElementById('search-date')?.value || document.getElementById('rides-date')?.value || todayPkClient();

  try {
    const data = await apiCall(`/api/trips/${encodeURIComponent(scheduleId)}/seats?date=${encodeURIComponent(selectedDate)}`, 'GET', null, false, silentRefresh);
    state.seatMap = data;
    state.currentSchedule = { schedule_id: scheduleId, travel_date: selectedDate, ...data };

    // Remove any selected seats that became unavailable in real time
    if (Array.isArray(data.seats) && state.selectedSeats.length > 0) {
      const seatById = new Map(data.seats.map((s) => [s.seat_id, s]));
      const evicted = [];
      state.selectedSeats = state.selectedSeats.filter((sid) => {
        const s = seatById.get(sid);
        if (!s || ['Booked', 'Held', 'Reserved', 'Unavailable', 'Maintenance'].includes(s.seat_status)) {
          evicted.push(sid);
          return false;
        }
        return true;
      });
      if (evicted.length && silentRefresh) {
        showToast(
          state.lang === 'ur'
            ? `سیٹ (${evicted.join(', ')}) کسی اور مسافر نے بک یا محفوظ کر لی ہے۔`
            : `Seat(s) ${evicted.join(', ')} became unavailable.`,
          'error',
        );
      }
    }

    renderSeatCoachHeader(data);
    renderFrontCabinBar(data);
    renderDeckTabs(data);
    renderBusGrid(data);
    updateSeatSummary();

    if (!silentRefresh) {
      startSeatLiveSync(scheduleId);
    }
  } catch {
    if (!silentRefresh) {
      gridContainer.innerHTML = '<div class="empty-state">Unable to load seat map.</div>';
    }
  }
}

function renderSeatCoachHeader(seatMap) {
  const hdr = document.getElementById('seat-coach-header');
  if (!hdr) return;
  const compName = seatMap.operator || 'EasyTravel';
  const logoHtml = seatMap.company_logo
    ? `<div class="company-logo-frame" style="width:42px;height:42px;"><img decoding="async" width="42" height="42" src="${escapeHtml(seatMap.company_logo)}" alt="${escapeHtml(compName)}" onerror="this.style.display='none';this.parentElement.textContent='${escapeHtml(getCompanyInitials(compName))}'"></div>`
    : `<div class="company-logo-frame" style="width:42px;height:42px;">${escapeHtml(getCompanyInitials(compName))}</div>`;
  const facs = Array.isArray(seatMap.facilities) ? seatMap.facilities.slice(0, 5) : [];

  hdr.innerHTML = `
    <div style="display:flex; align-items:center; gap:0.75rem;">
      ${logoHtml}
      <div>
        <div style="font-weight:800; color:var(--navy); font-size:1rem;">${escapeHtml(compName)} · ${escapeHtml(seatMap.bus_name || seatMap.bus_type || '')}</div>
        <div style="font-size:0.78rem; color:var(--text-muted);">
          ${escapeHtml(seatMap.layout_name || seatMap.arrangement || '2x2')}
          ${seatMap.registration_number ? ` · ${escapeHtml(seatMap.registration_number)}` : ''}
          ${seatMap.bus_model ? ` · ${escapeHtml(seatMap.bus_model)}` : ''}
        </div>
      </div>
    </div>
    <div class="facility-mini-list" style="margin-top:0;">
      ${facs.map((f) => `<span class="facility-mini-item">${escapeHtml(state.lang === 'ur' && f.nameUr ? f.nameUr : (f.name || f))}</span>`).join('')}
    </div>
  `;
}

function renderFrontCabinBar(seatMap) {
  const leftSlot = document.getElementById('bus-front-left');
  const rightSlot = document.getElementById('bus-front-right');
  if (!leftSlot || !rightSlot) return;

  const driverPos = String(seatMap.driver_position || 'left').toLowerCase() === 'right' ? 'right' : 'left';
  const doorPos = String(seatMap.door_position || 'left').toLowerCase() === 'right' ? 'right' : 'left';

  const driverHtml = `<span class="cabin-fixture-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><line x1="12" y1="3" x2="12" y2="10"/><line x1="4.5" y1="15.5" x2="10.2" y2="13"/><line x1="19.5" y1="15.5" x2="13.8" y2="13"/></svg>${escapeHtml(seatMap.front_label || t('seats.driverCabin'))}</span>`;
  const doorHtml = `<span class="cabin-fixture-pill"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h20"/><path d="M6 20V6a2 2 0 0 1 2-2h5v16"/><path d="M10 12h.01"/></svg>${escapeHtml(t('seats.door'))}</span>`;

  leftSlot.innerHTML = `${driverPos === 'left' ? driverHtml : ''}${doorPos === 'left' ? doorHtml : ''}`;
  rightSlot.innerHTML = `${driverPos === 'right' ? driverHtml : ''}${doorPos === 'right' ? doorHtml : ''}`;
}

function renderDeckTabs(seatMap) {
  const wrap = document.getElementById('seat-deck-tabs-wrap');
  const tabsEl = document.getElementById('seat-deck-tabs');
  if (!wrap || !tabsEl) return;

  const decksPresent = [...new Set((seatMap.seats || []).map((s) => s.deck || 'main'))];
  const hasLowerUpper = decksPresent.includes('lower') && decksPresent.includes('upper');
  if (!seatMap.has_upper_deck && !hasLowerUpper) {
    wrap.style.display = 'none';
    state.activeDeck = 'all';
    return;
  }

  wrap.style.display = 'block';
  const options = [
    { key: 'all', label: t('seats.allDecks') },
    { key: 'lower', label: t('seats.lowerDeck') },
    { key: 'upper', label: t('seats.upperDeck') },
  ];
  tabsEl.innerHTML = options.map((opt) => `
    <button type="button" class="deck-tab-btn ${state.activeDeck === opt.key ? 'active' : ''}" onclick="switchSeatDeck('${opt.key}')">${escapeHtml(opt.label)}</button>
  `).join('');
}

window.switchSeatDeck = function(deckKey) {
  state.activeDeck = deckKey;
  if (state.seatMap) {
    renderDeckTabs(state.seatMap);
    renderBusGrid(state.seatMap);
  }
};

function renderBusGrid(seatMap) {
  const container = document.getElementById('bus-grid-container');
  if (!container) return;

  const allSeats = Array.isArray(seatMap.seats) ? seatMap.seats : [];
  const decksInMap = [...new Set(allSeats.map((s) => s.deck || 'main'))];
  const isDoubleDeck = Boolean(seatMap.has_upper_deck || (decksInMap.includes('lower') && decksInMap.includes('upper')));
  const aisles = Array.isArray(seatMap.aisle_after_cols) ? seatMap.aisle_after_cols.map(Number) : [2];
  const colsCount = Number(seatMap.cols_count) || 4;
  const baseFare = Number(seatMap.ticket_price) || 0;

  const renderDeckSection = (deckKey, deckSeats) => {
    const rowsMap = new Map();
    deckSeats.forEach((seat) => {
      const r = Number(seat.row_no) || 1;
      if (!rowsMap.has(r)) rowsMap.set(r, new Map());
      rowsMap.get(r).set(Number(seat.col_no) || 1, seat);
    });

    const sortedRows = Array.from(rowsMap.entries()).sort((a, b) => a[0] - b[0]);
    const deckTitle = deckKey === 'upper' ? t('seats.upperDeck') : (deckKey === 'lower' ? t('seats.lowerDeck') : '');
    let sectionHtml = deckTitle
      ? `<div style="font-size:0.82rem; font-weight:800; color:var(--royal); margin:0.65rem 0 0.45rem; text-transform:uppercase; letter-spacing:0.05em;">${escapeHtml(deckTitle)}</div>`
      : '';

    sortedRows.forEach(([rowNum, colMap]) => {
      sectionHtml += `<div class="bus-row"><span class="bus-row-num tabular-nums">R${rowNum}</span>`;
      for (let c = 1; c <= colsCount; c++) {
        const seat = colMap.get(c);
        if (seat) {
          sectionHtml += renderSeatButtonHtml(seat, baseFare);
        } else {
          sectionHtml += `<div style="min-width:52px;height:50px;"></div>`;
        }
        if (aisles.includes(c) && c < colsCount) {
          sectionHtml += `<div class="aisle-gap">aisle</div>`;
        }
      }
      sectionHtml += `</div>`;
    });

    return sectionHtml;
  };

  if (isDoubleDeck) {
    const decksToShow = state.activeDeck === 'all' ? ['lower', 'upper'] : [state.activeDeck];
    container.innerHTML = decksToShow
      .map((dk) => renderDeckSection(dk, allSeats.filter((s) => (s.deck || 'lower') === dk)))
      .join('<div style="border-top:1.5px dashed var(--border); margin:1rem 0;"></div>');
  } else {
    container.innerHTML = renderDeckSection('main', allSeats);
  }
}

function renderSeatButtonHtml(seat, baseFare = 0) {
  const isMine = state.selectedSeats.includes(seat.seat_id) || seat.seat_status === 'Mine';
  const st = String(seat.seat_status || 'Available');
  const isBooked = st === 'Booked';
  const isHeld = st === 'Held' || st === 'Temporarily Locked';
  const isReserved = st === 'Reserved';
  const isUnavailable = st === 'Unavailable' || st === 'Maintenance';
  let statusClass = 'seat-available';
  let disabledAttr = '';

  if (isMine) statusClass = 'seat-mine';
  else if (isBooked) { statusClass = 'seat-booked'; disabledAttr = 'disabled'; }
  else if (isHeld) { statusClass = 'seat-held'; disabledAttr = 'disabled'; }
  else if (isReserved) { statusClass = 'seat-reserved'; disabledAttr = 'disabled'; }
  else if (isUnavailable) { statusClass = 'seat-unavailable'; disabledAttr = 'disabled'; }

  const catShort = seat.category && !/standard/i.test(seat.category)
    ? `<span class="seat-cat-mini">${escapeHtml(seat.category.replace('Sleeper ', '').slice(0, 6))}</span>`
    : '';
  const showCustomFare = seat.unit_fare != null && baseFare > 0 && Number(seat.unit_fare) !== Number(baseFare);
  const fareMini = showCustomFare ? `<span class="seat-fare-mini tabular-nums">${Number(seat.unit_fare).toLocaleString('en-PK')}</span>` : '';
  const titleText = `${seat.seat_number} · ${seat.category || 'Standard'} · ${st} · ${formatPrice(seat.unit_fare || baseFare)}`;

  return `<button type="button" class="seat-btn ${statusClass}" title="${escapeHtml(titleText)}" ${disabledAttr} onclick="handleSeatClick('${escapeHtml(seat.seat_id)}')">${catShort}<span>${escapeHtml(seat.seat_number)}</span>${fareMini}</button>`;
}

window.handleSeatClick = async function(seatId) {
  const scheduleId = state.currentSchedule ? state.currentSchedule.schedule_id : null;
  if (!scheduleId) return;

  const isMine = state.selectedSeats.includes(seatId);
  if (isMine) {
    if (state.token) {
      apiCall(`/api/trips/${scheduleId}/seats/${seatId}/lock`, 'DELETE', null, false, true).catch(() => {});
    }
    state.selectedSeats = state.selectedSeats.filter((s) => s !== seatId);
    if (state.selectedSeats.length === 0) clearSeatTimer();
  } else {
    const seatObj = state.seatMap && Array.isArray(state.seatMap.seats)
      ? state.seatMap.seats.find((s) => s.seat_id === seatId)
      : null;
    if (seatObj && ['Booked', 'Held', 'Reserved', 'Unavailable', 'Maintenance'].includes(seatObj.seat_status)) {
      showToast(`Seat ${seatId} is ${seatObj.seat_status} and cannot be selected.`, 'error');
      return;
    }
    if (state.selectedSeats.length >= 6) {
      showToast(state.lang === 'ur' ? 'زیادہ سے زیادہ 6 سیٹیں منتخب کی جا سکتی ہیں۔' : 'Maximum 6 seats per booking.', 'error');
      return;
    }
    if (state.token) {
      try {
        await apiCall(
          `/api/trips/${encodeURIComponent(scheduleId)}/seats/${encodeURIComponent(seatId)}/lock`,
          'POST',
          { date: state.currentSchedule ? state.currentSchedule.travel_date : todayPkClient() },
          false,
          true,
        );
      } catch (e) {
        if (e.status === 409) {
          showToast(e.message || 'Selected seat is no longer available.', 'error');
          loadSeatSelection(scheduleId);
          return;
        }
        if (e.status === 401) {
          showToast(state.lang === 'ur' ? 'براہ کرم دوبارہ لاگ ان کریں' : 'Login required to hold seats.', 'error');
          openAuthModal('login');
          return;
        }
      }
    }
    state.selectedSeats.push(seatId);
    if (!state.countdownInterval) startSeatCountdown();
  }

  state.busIdempotencyKey = null;
  if (state.seatMap) renderBusGrid(state.seatMap);
  updateSeatSummary();
};

function getSelectedSeatsTotal() {
  const sched = state.currentSchedule;
  const fallback = Number(sched && sched.ticket_price) || 0;
  const seatLookup = new Map(((state.seatMap && state.seatMap.seats) || []).map((s) => [s.seat_id, s]));
  return state.selectedSeats.reduce((sum, sid) => {
    const s = seatLookup.get(sid);
    return sum + (s && s.unit_fare != null ? Number(s.unit_fare) : fallback);
  }, 0);
}

function startSeatCountdown() {
  clearSeatTimer();
  state.countdownSeconds = 600;
  const banner = document.getElementById('seat-timer-banner');
  const timerDisplay = document.getElementById('seat-countdown');
  if (banner) banner.style.display = 'flex';

  state.countdownInterval = setInterval(() => {
    state.countdownSeconds--;
    if (state.countdownSeconds <= 0) {
      clearSeatTimer();
      state.selectedSeats = [];
      updateSeatSummary();
      if (state.seatMap) renderBusGrid(state.seatMap);
      showToast(state.lang === 'ur' ? 'سیٹ محفوظ رکھنے کا وقت ختم ہو گیا۔' : 'Seat hold timer expired. Please reselect seats.', 'error');
      return;
    }
    const mins = Math.floor(state.countdownSeconds / 60);
    const secs = state.countdownSeconds % 60;
    if (timerDisplay) timerDisplay.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, 1000);
}

function clearSeatTimer() {
  if (state.countdownInterval) {
    clearInterval(state.countdownInterval);
    state.countdownInterval = null;
  }
  const banner = document.getElementById('seat-timer-banner');
  if (banner) banner.style.display = 'none';
}

function updateSeatSummary() {
  const sched = state.currentSchedule;
  const count = state.selectedSeats.length;
  const baseUnit = sched ? (sched.ticket_price || 0) : 0;
  const total = getSelectedSeatsTotal();

  if (sched) {
    document.getElementById('summary-operator').textContent = `${sched.operator || '-'} (${sched.bus_type || sched.bus_category || ''})`;
    document.getElementById('summary-route').textContent = `${sched.from_city || 'Quetta'}${sched.via && sched.via !== 'Direct' ? ` → ${sched.via}` : ''} → ${sched.to_city || 'Karachi'}`;
    document.getElementById('summary-time').textContent = sched.departure_time || '07:30 AM';
    document.getElementById('summary-date').textContent = formatDate(sched.travel_date);
  }

  document.getElementById('summary-seat-count').textContent = `${count} / 6`;
  document.getElementById('summary-fare').textContent = formatPrice(baseUnit);
  document.getElementById('summary-total-price').textContent = formatPrice(total);

  const pillsEl = document.getElementById('summary-selected-seats-pills');
  if (pillsEl) {
    pillsEl.innerHTML = count === 0
      ? `<span class="text-muted" style="font-size: 0.8rem;">${escapeHtml(t('seats.noneSelected'))}</span>`
      : state.selectedSeats.map((s) => `<span class="badge badge-confirmed">${escapeHtml(s)}</span>`).join('');
  }

  const proceedBtn = document.getElementById('btn-proceed-passengers');
  if (proceedBtn) proceedBtn.disabled = count === 0;
}

// ============================================================================
// 4. Passenger & Payment (Bus Checkout)
// ============================================================================
function renderPassengerForm() {
  const sched = state.currentSchedule;
  const seats = state.selectedSeats;
  if (!sched || !seats.length) {
    navigateTo('rides');
    return;
  }

  const total = getSelectedSeatsTotal();
  document.getElementById('checkout-operator').textContent = `${sched.operator} (${sched.bus_type || sched.bus_category})`;
  document.getElementById('checkout-route').textContent = `${sched.from_city}${sched.via && sched.via !== 'Direct' ? ` → ${sched.via}` : ''} → ${sched.to_city}`;
  document.getElementById('checkout-time').textContent = `${formatDate(sched.travel_date)} · ${sched.departure_time}`;
  document.getElementById('checkout-seats').textContent = seats.join(', ');
  document.getElementById('checkout-total').textContent = formatPrice(total);

  const container = document.getElementById('passengers-inputs-container');
  container.innerHTML = seats.map((seatId, idx) => `
    <div class="passenger-box">
      <div style="font-size: 0.92rem; font-weight: 800; margin-bottom: 0.7rem; color: var(--royal);">
        ${state.lang === 'ur' ? `مسافر ${idx + 1} (سیٹ ${escapeHtml(seatId)})` : `Passenger ${idx + 1} (Seat ${escapeHtml(seatId)})`}
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 0.85rem;">
        <div class="form-group">
          <label class="form-label" for="pass-name-${idx}">${escapeHtml(t('checkout.fullName'))}</label>
          <input type="text" id="pass-name-${idx}" class="form-control" value="${idx === 0 && state.user ? escapeHtml(state.user.name) : ''}" placeholder="Muhammad Ali" required minlength="2">
        </div>
        <div class="form-group">
          <label class="form-label" for="pass-cnic-${idx}">${escapeHtml(t('auth.cnic'))}</label>
          <input type="text" id="pass-cnic-${idx}" class="form-control" value="${idx === 0 && state.user ? escapeHtml(state.user.cnic) : ''}" placeholder="12345-1234567-1" required pattern="^[0-9]{5}-[0-9]{7}-[0-9]$">
        </div>
        ${idx === 0 ? `
          <div class="form-group">
            <label class="form-label" for="pass-phone-0">${escapeHtml(t('auth.phone'))}</label>
            <input type="tel" id="pass-phone-0" class="form-control" value="${state.user ? escapeHtml(state.user.phone || '') : ''}" placeholder="0300-1234567" required>
          </div>
          <div class="form-group">
            <label class="form-label" for="pass-email-0">${escapeHtml(t('auth.email'))}</label>
            <input type="email" id="pass-email-0" class="form-control" value="${state.user ? escapeHtml(state.user.email || '') : ''}" placeholder="name@example.com">
          </div>
        ` : ''}
      </div>
    </div>
  `).join('');

  seats.forEach((_, idx) => {
    const cnicInput = document.getElementById(`pass-cnic-${idx}`);
    if (cnicInput) attachCNICMask(cnicInput);
  });

  const errBanner = document.getElementById('bus-checkout-error');
  if (errBanner) {
    errBanner.style.display = 'none';
    errBanner.textContent = '';
  }
}

function showBusCheckoutError(message) {
  const clean = Notify.sanitize(message);
  const errBanner = document.getElementById('bus-checkout-error');
  if (errBanner) {
    errBanner.textContent = clean;
    errBanner.style.display = 'block';
  }
  showToast(clean, 'error');
}

function formatBusSubmitError(err) {
  if (!err || !err.status) {
    return state.lang === 'ur'
      ? 'نیٹ ورک خرابی: سرور سے رابطہ نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔'
      : 'Network error while submitting booking. Please try again.';
  }
  if (err.status === 401) {
    return state.lang === 'ur' ? 'بکنگ جمع کرانے کے لیے لاگ ان درکار ہے۔' : 'Login required. Please sign in and retry.';
  }
  if (err.status === 409) {
    const unavail = err.details && Array.isArray(err.details.unavailable) ? err.details.unavailable : null;
    if (unavail && unavail.length) {
      return state.lang === 'ur'
        ? `منتخب سیٹ (${unavail.join(', ')}) اب دستیاب نہیں ہے۔ براہ کرم دوسری سیٹ منتخب کریں۔`
        : `Selected seat (${unavail.join(', ')}) is no longer available. Please choose another seat.`;
    }
    if (/transaction/i.test(err.message || '')) {
      return state.lang === 'ur'
        ? 'یہ ٹرانزیکشن ریفرنس پہلے ہی استعمال ہو چکا ہے۔ براہ کرم درست رسید نمبر درج کریں۔'
        : 'Payment reference already used for another booking. Please verify your receipt ID.';
    }
    return err.message || 'Selected seat is no longer available.';
  }
  if (err.status === 400 || err.status === 404) {
    return err.message || (state.lang === 'ur' ? 'بکنگ کی معلومات درست نہیں ہیں۔' : 'Booking validation failed. Please review your details.');
  }
  if (err.status === 503) {
    return state.lang === 'ur'
      ? 'ڈیٹابیس عارضی طور پر مصروف ہے۔ چند سیکنڈ بعد دوبارہ کوشش کریں۔'
      : 'Database temporarily unavailable. Please try again in a few seconds.';
  }
  return state.lang === 'ur'
    ? 'بکنگ محفوظ کرنے میں عارضی مسئلہ آیا ہے۔ براہ کرم چند لمحوں بعد دوبارہ کوشش کریں۔'
    : 'Unable to submit booking right now. Please try again in a moment.';
}

async function handlePassengerPaymentSubmit(e) {
  e.preventDefault();
  const sched = state.currentSchedule;
  const seats = state.selectedSeats;
  if (!sched || !seats.length) {
    navigateTo('rides');
    return;
  }

  const errBanner = document.getElementById('bus-checkout-error');
  if (errBanner) {
    errBanner.style.display = 'none';
    errBanner.textContent = '';
  }

  const passengers = [];
  const cnicRegex = /^[0-9]{5}-[0-9]{7}-[0-9]$/;
  const phoneRegex = /^(\+?92|0)?3\d{2}-?\d{7}$/;
  const leadPhone = document.getElementById('pass-phone-0')?.value.trim() || '';
  const leadEmail = document.getElementById('pass-email-0')?.value.trim() || (state.user ? state.user.email : 'guest@easetraveling.pk');

  if (!phoneRegex.test(leadPhone.replace(/\s+/g, ''))) {
    showBusCheckoutError(
      state.lang === 'ur'
        ? 'درست پاکستانی موبائل نمبر درج کریں (مثلاً 0300-1234567)'
        : 'Please enter a valid Pakistani mobile number (e.g. 0300-1234567)',
    );
    document.getElementById('pass-phone-0')?.focus();
    return;
  }

  for (let i = 0; i < seats.length; i++) {
    const nameInput = document.getElementById(`pass-name-${i}`);
    const cnicInput = document.getElementById(`pass-cnic-${i}`);
    const name = nameInput ? nameInput.value.trim() : '';
    const cnic = cnicInput ? cnicInput.value.trim() : '';

    if (name.length < 2) {
      showBusCheckoutError(state.lang === 'ur' ? `مسافر ${i + 1} کا صحیح نام درج کریں` : `Enter valid name for Passenger ${i + 1}`);
      nameInput?.focus();
      return;
    }
    if (!cnicRegex.test(cnic)) {
      showBusCheckoutError(state.lang === 'ur' ? `مسافر ${i + 1} کا شناختی کارڈ غلط ہے (12345-1234567-1)` : `Invalid CNIC for Passenger ${i + 1} (12345-1234567-1)`);
      cnicInput?.focus();
      return;
    }
    passengers.push({ seatId: seats[i], name, cnic, phone: leadPhone, email: leadEmail });
  }

  const paymentMethod = document.querySelector('input[name="payment_method"]:checked')?.value || 'EasyPaisa';
  const transactionId = document.getElementById('pay-trans-id')?.value.trim();
  if (!transactionId || transactionId.length < 4) {
    showBusCheckoutError(
      state.lang === 'ur'
        ? 'براہ کرم درست ٹرانزیکشن ریفرنس آئی ڈی درج کریں (کم از کم 4 حروف)'
        : 'Please enter a valid payment Transaction Reference ID (min 4 characters)',
    );
    document.getElementById('pay-trans-id')?.focus();
    return;
  }

  const submitBtn = document.getElementById('btn-submit-booking');
  if (submitBtn) submitBtn.disabled = true;

  if (!state.busIdempotencyKey) {
    state.busIdempotencyKey = (window.crypto && typeof window.crypto.randomUUID === 'function')
      ? `bus-${window.crypto.randomUUID()}`
      : `bus-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  try {
    const res = await apiCall(
      '/api/bookings/bus',
      'POST',
      {
        scheduleId: sched.schedule_id,
        travelDate: sched.travel_date,
        passengers,
        paymentMethod,
        transactionId,
        idempotencyKey: state.busIdempotencyKey,
      },
      false,
      true,
      { 'Idempotency-Key': state.busIdempotencyKey },
    );

    clearSeatTimer();
    state.selectedSeats = [];
    state.busIdempotencyKey = null;
    state.lastBooking = { ...res, passengers, paymentMethod, transactionId, schedule: sched };
    localStorage.setItem('et_active_booking', JSON.stringify(state.lastBooking));

    showToast(
      state.lang === 'ur' ? 'بکنگ موصول ہو گئی! اسٹیٹس: تصدیق کے زیر التواء' : 'Booking submitted! Status: Pending Verification',
      'success'
    );
    navigateTo('ticket');
  } catch (err) {
    const safeMsg = formatBusSubmitError(err);
    showBusCheckoutError(safeMsg);
    if (err && err.status === 401) {
      openAuthModal('login');
    } else if (err && err.status === 409) {
      state.busIdempotencyKey = null;
      const unavail = err.details && Array.isArray(err.details.unavailable) ? err.details.unavailable : null;
      if (unavail && unavail.length) {
        const dropSet = new Set(unavail.map((s) => String(s).toUpperCase()));
        state.selectedSeats = state.selectedSeats.filter((s) => !dropSet.has(String(s).toUpperCase()));
      } else if (/transaction/i.test(err.message || '')) {
        document.getElementById('pay-trans-id')?.focus();
      }
    }
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

// ============================================================================
// 5. E-Ticket / Booking Confirmation View
// ============================================================================
function renderTicketView() {
  let booking = state.lastBooking;
  if (!booking) {
    try {
      const saved = localStorage.getItem('et_active_booking');
      if (saved) booking = JSON.parse(saved);
    } catch {}
  }
  if (!booking) {
    navigateTo('find-booking');
    return;
  }

  const bookingId = booking.bookingRef || booking.booking_ref || booking.id || 'ET-000000';
  document.getElementById('ticket-ref-val').textContent = bookingId;
  document.getElementById('ticket-number-val').textContent = booking.ticketNumber || booking.ticket_number || 'TKT-2026-00000';
  document.getElementById('ticket-amount-val').textContent = formatPrice(booking.totalAmount || booking.total_amount || (booking.amount && booking.amount.total) || 0);
  document.getElementById('ticket-method-val').textContent = booking.paymentMethod || booking.payment_method || 'EasyPaisa';

  const statusText = booking.status || booking.booking_status || 'Pending Verification';
  const statusEl = document.getElementById('ticket-status-val');
  if (statusEl) {
    statusEl.textContent = translateStatus(statusText);
    statusEl.className = `badge ${getStatusBadgeClass(statusText)}`;
  }

  const transWrap = document.getElementById('ticket-trans-wrap');
  if (transWrap) {
    const tx = booking.transactionId || booking.transaction_id;
    transWrap.textContent = tx ? ` · Ref: ${tx}` : '';
  }

  const routeStr = booking.route || (booking.sourceCity && booking.destinationCity
    ? `${booking.sourceCity} → ${booking.destinationCity}`
    : (booking.from && booking.to
      ? `${booking.from} → ${booking.to}`
      : (booking.schedule ? `${booking.schedule.from_city} → ${booking.schedule.to_city}` : 'EasyTravel Route')));
  document.getElementById('ticket-route-val').textContent = routeStr;

  const timeStr = booking.departureTime || booking.time || (booking.schedule ? booking.schedule.departure_time : '-');
  const travelDate = booking.travelDate || booking.travel_date || booking.date;
  document.getElementById('ticket-time-val').textContent = `${travelDate ? formatDate(travelDate) + ' · ' : ''}${timeStr}`;

  const listContainer = document.getElementById('ticket-passenger-list');
  if (listContainer) {
    const pList = booking.passengers || [];
    const seatArr = booking.seats || [];
    listContainer.innerHTML = pList.map((p, i) => `
      <div style="display:flex; justify-content:space-between; padding:0.45rem 0; border-bottom:1px solid var(--border);">
        <span><strong>${i + 1}. ${escapeHtml(p.name)}</strong> (${escapeHtml(p.cnic || '')})</span>
        <strong style="color:var(--royal);">${escapeHtml(p.seatLabel || ('Seat ' + (p.seatId || p.seat || seatArr[i] || '')))}</strong>
      </div>
    `).join('');
  }

  const dlBtn = document.getElementById('btn-download-official-ticket');
  if (dlBtn) {
    const isConfirmed = (statusText === 'Confirmed' || statusText === 'Completed') && booking.paymentVerified !== false;
    const hasAuth = Boolean(state.token || state.authenticated || state.otpAccessTokens[bookingId]);
    if (isConfirmed && hasAuth) {
      dlBtn.disabled = false;
      dlBtn.textContent = t('ticket.downloadVerified');
      dlBtn.onclick = () => window.downloadVerifiedTicket(bookingId);
    } else if (isConfirmed && !hasAuth) {
      dlBtn.disabled = false;
      dlBtn.textContent = state.lang === 'ur' ? 'ڈاؤن لوڈ کے لیے تصدیق کریں' : 'Verify Account / OTP to Download';
      dlBtn.onclick = () => {
        showToast(state.lang === 'ur' ? 'ٹکٹ ڈاؤن لوڈ کرنے کے لیے لاگ ان یا فون OTP تصدیق درکار ہے' : 'Please sign in or verify via Phone OTP to download.', 'error');
        navigateTo('find-booking');
      };
    } else {
      dlBtn.disabled = true;
      dlBtn.textContent = t('ticket.lockedBtn');
      dlBtn.onclick = null;
    }
  }
}

// ============================================================================
// 6. 2D Car Booking (Toyota Corolla GLi, Grande, Fielder)
// ============================================================================
function initCarFilterDefaults() {
  const startEl = document.getElementById('car-start-date');
  const today = todayPkClient();
  if (startEl) {
    startEl.min = today;
    if (!startEl.value) startEl.value = today;
  }
}

function getCarRouteFares(routeStr) {
  const isSukkur = String(routeStr || '').toLowerCase().includes('sukkur');
  return isSukkur
    ? { key: 'sukkur', label: t('car.routeSukkur'), front: 11000, back: 10000, complete: 40000 }
    : { key: 'khuzdar', label: t('car.routeKhuzdar'), front: 8500, back: 7500, complete: 30000 };
}

async function loadCars(forceRefresh = false) {
  const container = document.getElementById('cars-grid-container');
  if (!container) return;
  container.innerHTML = renderSkeletonGrid(3, true);

  const route = document.getElementById('car-route-filter')?.value || 'Quetta - Khuzdar';
  const date = document.getElementById('car-start-date')?.value || todayPkClient();

  try {
    const cars = await publicGetCached(
      `/api/cars?includeBooked=1&route=${encodeURIComponent(route)}&date=${encodeURIComponent(date)}`,
      15000,
      forceRefresh,
    );
    if (!cars || !cars.length) {
      container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>No 2D Cars Available</h3></div>';
      return;
    }

    container.innerHTML = cars.map((car) => renderCarCardHtml(car, route, car.bookedSeats || [])).join('');
  } catch {
    container.innerHTML = renderSectionRetryHtml(
      state.lang === 'ur' ? 'کاریں لوڈ نہیں ہو سکیں۔' : 'Unable to load 2D cars right now.',
      'loadCars(true)',
    );
  }
}

function renderCarCardHtml(car, route, bookedSeats = []) {
  const fares = getCarRouteFares(route);
  const availCount = Math.max(0, 4 - bookedSeats.length);
  const seatsText = state.lang === 'ur' ? `${availCount} / 4 سیٹیں خالی` : `${availCount} / 4 Seats Free`;
  const bookLabel = state.lang === 'ur' ? 'سیٹ / کار بک کریں ←' : 'Select Seat / Book →';

  return `
    <div class="car-card">
      <div class="car-image-box">
        <img loading="lazy" decoding="async" width="400" height="225" class="car-image" src="${escapeHtml(car.image_2d_url)}" alt="${escapeHtml(car.model)}" onerror="this.onerror=null;this.src='/assets/images/cars/corolla-gli.webp'">
      </div>
      <div class="car-card-body">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.4rem;">
          <div>
            <h3 style="font-size:1.15rem;">${escapeHtml(car.model)}</h3>
            <span style="font-size:0.82rem; color:var(--text-muted);">${escapeHtml(car.type)}</span>
          </div>
          <span class="badge tabular-nums ${availCount > 0 ? 'badge-confirmed' : 'badge-cancelled'}">${escapeHtml(seatsText)}</span>
        </div>

        <div class="facility-mini-list" style="margin:0.55rem 0 0.9rem;">
          ${(car.features || []).slice(0, 4).map((f) => `<span class="facility-mini-item">${escapeHtml(f)}</span>`).join('')}
        </div>

        <div style="font-size:0.84rem; background:var(--surface-alt); border:1px solid var(--border); border-radius:8px; padding:0.65rem 0.85rem; margin-bottom:0.9rem;">
          <div style="display:flex; justify-content:space-between;"><span>${escapeHtml(t('car.frontSeat'))}:</span><strong class="tabular-nums">${formatPrice(fares.front)}</strong></div>
          <div style="display:flex; justify-content:space-between;"><span>${escapeHtml(t('car.backSeat'))}:</span><strong class="tabular-nums">${formatPrice(fares.back)}</strong></div>
          <div style="display:flex; justify-content:space-between; color:var(--royal);"><span>${escapeHtml(t('car.completeCar'))}:</span><strong class="tabular-nums">${formatPrice(fares.complete)}</strong></div>
        </div>

        <button type="button" class="btn btn-primary" style="width:100%; margin-top:auto;" onclick="openCarModal('${escapeHtml(car.car_id)}')" ${availCount === 0 ? 'disabled' : ''}>
          ${availCount === 0 ? (state.lang === 'ur' ? 'مکمل بک ہے' : 'Fully Booked') : escapeHtml(bookLabel)}
        </button>
      </div>
    </div>
  `;
}

window.openCarModal = async function(carId) {
  try {
    const cars = await publicGetCached('/api/cars');
    const car = cars.find((c) => c.car_id === carId);
    if (!car) return;

    state.currentCar = car;
    state.carSelectedSeats = [];

    document.getElementById('car-modal-id').value = car.car_id;
    document.getElementById('car-modal-model').textContent = car.model;
    document.getElementById('car-modal-type').textContent = `${car.type} · 4 Passengers · 1 Luggage / Passenger`;

    const routeFilter = document.getElementById('car-route-filter')?.value || 'Quetta - Khuzdar';
    document.getElementById('car-book-route').value = routeFilter;

    const today = todayPkClient();
    const dateVal = document.getElementById('car-start-date')?.value || today;
    const startInput = document.getElementById('car-book-start');
    startInput.min = today;
    startInput.value = dateVal;

    const completeToggle = document.getElementById('car-complete-toggle');
    if (completeToggle) completeToggle.checked = false;

    if (state.user) {
      document.getElementById('car-pass-name').value = state.user.name || '';
      document.getElementById('car-pass-phone').value = state.user.phone || '';
      document.getElementById('car-pass-cnic').value = state.user.cnic || '';
    }

    await refreshCarModalBookedSeats();
    document.getElementById('car-modal').classList.add('open');
  } catch {
    showToast('Failed to open car booking modal', 'error');
  }
};

async function refreshCarModalBookedSeats() {
  const carId = document.getElementById('car-modal-id')?.value;
  const route = document.getElementById('car-book-route')?.value || 'Quetta - Khuzdar';
  const date = document.getElementById('car-book-start')?.value || todayPkClient();
  if (!carId) return;

  try {
    const res = await apiCall(`/api/cars/booked-seats?carId=${encodeURIComponent(carId)}&route=${encodeURIComponent(route)}&date=${encodeURIComponent(date)}`, 'GET', null, false, true);
    state.carReservedSeats = (res.bookedSeats || []).map(Number);
  } catch {
    state.carReservedSeats = [];
  }

  state.carSelectedSeats = state.carSelectedSeats.filter((s) => !state.carReservedSeats.includes(s));
  const completeToggle = document.getElementById('car-complete-toggle');
  if (completeToggle) {
    completeToggle.disabled = state.carReservedSeats.length > 0;
    if (state.carReservedSeats.length > 0) completeToggle.checked = false;
  }

  updateCarModalPricing();
}

function updateCarModalPricing() {
  const route = document.getElementById('car-book-route')?.value || 'Quetta - Khuzdar';
  const fares = getCarRouteFares(route);
  const completeToggle = document.getElementById('car-complete-toggle');
  const isComplete = completeToggle && completeToggle.checked && state.carReservedSeats.length === 0;

  if (isComplete) {
    state.carSelectedSeats = [1, 2, 3, 4];
  }

  for (let s = 1; s <= 4; s++) {
    const btn = document.getElementById(`car-seat-btn-${s}`);
    const priceEl = document.getElementById(`car-seat-price-${s}`);
    if (!btn) continue;

    const isReserved = state.carReservedSeats.includes(s);
    const isSelected = state.carSelectedSeats.includes(s);

    btn.disabled = isReserved;
    btn.classList.toggle('reserved', isReserved);
    btn.classList.toggle('selected', !isReserved && isSelected);

    if (priceEl) {
      if (isReserved) priceEl.textContent = state.lang === 'ur' ? 'بک شدہ' : 'Reserved';
      else priceEl.textContent = formatPrice(s === 1 ? fares.front : fares.back);
    }
  }

  let total = 0;
  if (isComplete || state.carSelectedSeats.length === 4) {
    total = fares.complete;
  } else {
    state.carSelectedSeats.forEach((s) => { total += s === 1 ? fares.front : fares.back; });
  }

  const seatsEl = document.getElementById('car-calc-seats');
  const totalEl = document.getElementById('car-calc-total');
  if (seatsEl) {
    if (!state.carSelectedSeats.length) seatsEl.textContent = '-';
    else if (state.carSelectedSeats.length === 4) seatsEl.textContent = t('car.completeCar');
    else seatsEl.textContent = state.carSelectedSeats.map((s) => (s === 1 ? t('car.frontSeat') : `${t('car.backSeat')} (${s})`)).join(', ');
  }
  if (totalEl) totalEl.textContent = formatPrice(total);
}

async function handleCarBookingSubmit(e) {
  e.preventDefault();
  const carId = document.getElementById('car-modal-id').value;
  const route = document.getElementById('car-book-route').value;
  const travelDate = document.getElementById('car-book-start').value;
  const isCompleteCar = document.getElementById('car-complete-toggle').checked;
  const passengerName = document.getElementById('car-pass-name').value.trim();
  const passengerPhone = document.getElementById('car-pass-phone').value.trim();
  const passengerCnic = document.getElementById('car-pass-cnic').value.trim();
  const paymentMethod = document.getElementById('car-payment-method').value;
  const transactionId = document.getElementById('car-trans-id').value.trim();

  const seats = isCompleteCar ? [1, 2, 3, 4] : [...state.carSelectedSeats];
  if (!seats.length) {
    showToast(state.lang === 'ur' ? 'کم از کم ایک سیٹ یا مکمل کار منتخب کریں' : 'Please select at least one seat or Complete Car.', 'error');
    return;
  }
  if (!/^[0-9]{5}-[0-9]{7}-[0-9]$/.test(passengerCnic)) {
    showToast(state.lang === 'ur' ? 'شناختی کارڈ نمبر درست فارمیٹ میں درج کریں (12345-1234567-1)' : 'Enter valid CNIC (12345-1234567-1)', 'error');
    return;
  }

  const btn = document.getElementById('btn-submit-car');
  if (btn) btn.disabled = true;

  try {
    const res = await apiCall('/api/cars/book', 'POST', {
      carId,
      route,
      travelDate,
      seats,
      isCompleteCar,
      passengerName,
      passengerPhone,
      passengerCnic,
      paymentMethod,
      transactionId,
    });

    document.getElementById('car-modal').classList.remove('open');
    state.lastBooking = {
      ...res,
      passengers: [{
        name: passengerName,
        cnic: passengerCnic,
        seatLabel: seats.length === 4 ? t('car.completeCar') : seats.map((s) => (s === 1 ? t('car.frontSeat') : `Seat ${s}`)).join(', '),
      }],
    };
    localStorage.setItem('et_active_booking', JSON.stringify(state.lastBooking));

    showToast(
      state.lang === 'ur' ? `کار بکنگ جمع ہو گئی! ریفرنس: ${res.bookingRef}` : `Car booking submitted! Ref: ${res.bookingRef}`,
      'success'
    );
    navigateTo('ticket');
  } catch {
    await refreshCarModalBookedSeats();
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ============================================================================
// 7. Secure Ticket Access (Reference Status Check, Phone OTP, My Bookings, Download)
// ============================================================================
function clearOtpTimers() {
  if (state.otpExpiryInterval) {
    clearInterval(state.otpExpiryInterval);
    state.otpExpiryInterval = null;
  }
  if (state.otpCooldownInterval) {
    clearInterval(state.otpCooldownInterval);
    state.otpCooldownInterval = null;
  }
}

function startOtpTimers(expiresInSec = 300, resendAfterSec = 60) {
  clearOtpTimers();
  let expRemaining = Math.max(0, Number(expiresInSec) || 300);
  let cdRemaining = Math.max(0, Number(resendAfterSec) || 60);

  const badgeEl = document.getElementById('otp-expiry-badge');
  const resendBtn = document.getElementById('btn-resend-otp');

  const updateExpiryText = () => {
    if (!badgeEl) return;
    const m = Math.floor(expRemaining / 60);
    const s = expRemaining % 60;
    badgeEl.textContent = expRemaining > 0
      ? `${m}:${String(s).padStart(2, '0')}`
      : (state.lang === 'ur' ? 'میعاد ختم' : 'Expired');
    badgeEl.className = `badge ${expRemaining > 0 ? 'badge-pending' : 'badge-cancelled'}`;
  };

  const updateResendText = () => {
    if (!resendBtn) return;
    if (cdRemaining > 0) {
      resendBtn.disabled = true;
      resendBtn.textContent = `${t('otp.resendBtn')} (${cdRemaining}s)`;
    } else {
      resendBtn.disabled = false;
      resendBtn.textContent = t('otp.resendBtn');
    }
  };

  updateExpiryText();
  updateResendText();

  state.otpExpiryInterval = setInterval(() => {
    expRemaining = Math.max(0, expRemaining - 1);
    updateExpiryText();
    if (expRemaining <= 0) {
      clearInterval(state.otpExpiryInterval);
      state.otpExpiryInterval = null;
    }
  }, 1000);

  state.otpCooldownInterval = setInterval(() => {
    cdRemaining = Math.max(0, cdRemaining - 1);
    updateResendText();
    if (cdRemaining <= 0) {
      clearInterval(state.otpCooldownInterval);
      state.otpCooldownInterval = null;
    }
  }, 1000);
}

async function handleCheckRefOnly() {
  const ref = document.getElementById('find-ref')?.value.trim();
  const resultsContainer = document.getElementById('find-booking-results');
  if (!ref) {
    showToast(state.lang === 'ur' ? 'بکنگ ریفرنس نمبر درج کریں' : 'Please enter your booking reference number', 'error');
    return;
  }

  resultsContainer.innerHTML = '<div class="spinner"></div>';
  try {
    const res = await apiCall(`/api/tickets/reference?ref=${encodeURIComponent(ref)}`);
    const b = res.booking;
    const status = b.status || 'Pending Verification';
    resultsContainer.innerHTML = `
      <div class="booking-item-card">
        <div class="booking-item-header">
          <div>
            <span class="badge ${b.type === 'bus' ? 'badge-seater' : 'badge-sleeper'}">${escapeHtml((b.type || 'bus').toUpperCase())}</span>
            <strong style="font-family:monospace; margin:0 0.45rem;">${escapeHtml(b.bookingRef || b.id)}</strong>
          </div>
          <span class="badge ${getStatusBadgeClass(status)}">${escapeHtml(translateStatus(status))}</span>
        </div>
        <div style="font-size:0.9rem; margin-bottom:0.85rem; line-height:1.7;">
          <div><strong>${escapeHtml(b.route || '-')}</strong>${b.departureTime ? ` · ${escapeHtml(b.departureTime)}` : ''}</div>
          <div style="color:var(--text-muted); font-size:0.84rem;">${escapeHtml(t('summary.date'))} ${escapeHtml(formatDate(b.travelDate) || '-')}</div>
        </div>
        <div class="policy-note" style="margin:0;">
          ${escapeHtml(b.securityNotice || 'Private passenger details and ticket downloads are protected. Sign in or verify your registered mobile number with OTP above.')}
        </div>
      </div>
    `;
  } catch {
    resultsContainer.innerHTML = `<div class="empty-state"><h3>${state.lang === 'ur' ? 'کوئی بکنگ نہیں ملی' : 'No matching booking found'}</h3></div>`;
  }
}

async function requestPhoneOtpFlow() {
  const ref = document.getElementById('find-ref')?.value.trim();
  const phone = document.getElementById('find-phone')?.value.trim();
  const sendBtn = document.getElementById('btn-send-otp');
  if (!ref || !phone) {
    showToast(
      state.lang === 'ur' ? 'بکنگ ریفرنس اور رجسٹرڈ موبائل نمبر دونوں درج کریں' : 'Please enter both your Booking Reference and Registered Mobile Number',
      'error'
    );
    return;
  }

  if (sendBtn) sendBtn.disabled = true;
  try {
    const res = await apiCall('/api/tickets/otp/request', 'POST', { bookingRef: ref, phone });
    state.otpChallenge = { bookingRef: res.bookingRef || ref.toUpperCase(), phone };
    const panel = document.getElementById('otp-verify-panel');
    const hint = document.getElementById('otp-sent-hint');
    const otpInput = document.getElementById('otp-code-input');
    if (panel) panel.style.display = 'block';
    if (hint) {
      hint.textContent = state.lang === 'ur'
        ? `${res.maskedPhone || ''} پر 6 ہندسوں کا OTP کوڈ بھیجا گیا ہے۔`
        : `Sent 6-digit SMS code to ${res.maskedPhone || 'your registered number'}.`;
    }
    if (otpInput) {
      otpInput.value = '';
      otpInput.focus();
    }
    startOtpTimers(res.expiresInSeconds || 300, res.resendAfterSeconds || 60);
    showToast(res.message || 'Verification code sent to your mobile number', 'success');
  } catch {
    // Error toast already displayed by apiCall
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

async function handleVerifyOtpSubmit(e) {
  e.preventDefault();
  const ref = (state.otpChallenge && state.otpChallenge.bookingRef) || document.getElementById('find-ref')?.value.trim();
  const phone = (state.otpChallenge && state.otpChallenge.phone) || document.getElementById('find-phone')?.value.trim();
  const otp = document.getElementById('otp-code-input')?.value.trim();
  const resultsContainer = document.getElementById('find-booking-results');
  const verifyBtn = document.getElementById('btn-verify-otp');

  if (!ref || !phone || !/^\d{6}$/.test(otp || '')) {
    showToast(state.lang === 'ur' ? 'براہ کرم 6 ہندسوں کا صحیح OTP درج کریں' : 'Please enter a valid 6-digit OTP code', 'error');
    return;
  }

  if (verifyBtn) verifyBtn.disabled = true;
  try {
    const res = await apiCall('/api/tickets/otp/verify', 'POST', { bookingRef: ref, phone, otp });
    const booking = res.booking;
    const bookingId = booking.booking_ref || booking.id;
    state.otpAccessTokens[bookingId] = res.accessToken;
    clearOtpTimers();

    const panel = document.getElementById('otp-verify-panel');
    if (panel) panel.style.display = 'none';

    if (resultsContainer) {
      resultsContainer.innerHTML = renderBookingCardHtml({ ...booking, downloadable: Boolean(res.downloadable) }, false);
    }
    showToast(
      state.lang === 'ur' ? 'OTP تصدیق مکمل! اب آپ اپنا ٹکٹ دیکھ سکتے ہیں۔' : 'Mobile number verified! Your ticket is now unlocked.',
      'success'
    );
  } catch {
    // Error toast already handled by apiCall
  } finally {
    if (verifyBtn) verifyBtn.disabled = false;
  }
}

window.viewAuthorizedTicket = async function(bookingId) {
  const id = String(bookingId || '').trim().toUpperCase();
  const otpToken = state.otpAccessTokens[id];
  const extraHeaders = otpToken ? { 'X-Ticket-Access-Token': otpToken } : null;
  try {
    const res = await apiCall(`/api/tickets/${encodeURIComponent(id)}`, 'GET', null, !otpToken, false, extraHeaders);
    const b = res.booking;
    state.lastBooking = {
      ...b,
      bookingRef: b.booking_ref || b.id,
      ticketNumber: b.ticket_number || b.ticketNumber,
      totalAmount: b.total_amount || (b.amount && b.amount.total) || b.totalAmount || 0,
      paymentMethod: b.payment_method || b.paymentMethod,
      transactionId: b.transaction_id || b.transactionId,
      travelDate: b.travel_date || b.date || b.travelDate,
      departureTime: b.departure_time || b.time || b.departureTime,
      sourceCity: b.from_city || b.from || b.sourceCity,
      destinationCity: b.to_city || b.to || b.destinationCity,
      downloadable: Boolean(res.downloadable),
    };
    localStorage.setItem('et_active_booking', JSON.stringify(state.lastBooking));
    navigateTo('ticket');
  } catch {}
};

window.downloadVerifiedTicket = async function(bookingId) {
  const id = String(bookingId || '').trim().toUpperCase();
  const otpToken = state.otpAccessTokens[id];
  if (!state.token && !state.authenticated && !otpToken) {
    showToast(state.lang === 'ur' ? 'پہلے لاگ ان یا فون OTP سے تصدیق کریں' : 'Please sign in or verify via Phone OTP first.', 'error');
    return;
  }

  const headers = {};
  if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
  if (otpToken) headers['X-Ticket-Access-Token'] = otpToken;

  try {
    const res = await fetch(`${API}/api/tickets/${encodeURIComponent(id)}/download`, { headers, credentials: 'include' });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      showToast(errData.error || 'Ticket download denied', 'error');
      return;
    }
    const html = await res.text();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EasyTravel-Ticket-${id}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(state.lang === 'ur' ? 'تصدیق شدہ ٹکٹ ڈاؤن لوڈ ہو گیا' : `Downloaded verified ticket ${id}`, 'success');
  } catch {
    showToast(state.lang === 'ur' ? 'ٹکٹ ڈاؤن لوڈ کرنے میں خرابی آئی' : 'Failed to download ticket', 'error');
  }
};

function renderBookingCardHtml(b, showCancelAction = false) {
  const status = b.ticket_status || b.booking_status || b.status || 'Pending Verification';
  const badgeClass = getStatusBadgeClass(status);
  const bookingId = b.booking_ref || b.id;
  const bType = b.booking_type || b.type || 'bus';
  const isConfirmedVerified = (status === 'Confirmed' || status === 'Completed') && b.paymentVerified !== false;
  const downloadable = typeof b.downloadable === 'boolean' ? b.downloadable : isConfirmedVerified;
  const canCancel = showCancelAction && bType === 'bus' && (status === 'Confirmed' || status === 'Pending Verification');

  const passengerRows = Array.isArray(b.items) && b.items.length
    ? b.items
    : (b.passengers || []).map((p, i) => ({
        passenger_name: p.name,
        source_city: b.from_city || b.from,
        destination_city: b.to_city || b.to,
        departure_time: b.departure_time || b.time,
        seat_number: (b.seats || [])[i] || '',
        car_model: b.carModel || b.operatorName,
        route: b.route || `${b.from || ''} → ${b.to || ''}`,
        seats: (b.seats || []).join(', '),
        price: (b.amount && b.amount.total) || b.totalAmount || 0,
      }));

  const itemsHtml = passengerRows.map((item) => {
    if (bType === 'bus') {
      return `
        <div style="font-size:0.88rem; padding:0.35rem 0; border-bottom:1px dashed var(--border); display:flex; justify-content:space-between;">
          <span><strong>${escapeHtml(item.passenger_name)}</strong> · ${escapeHtml(item.source_city || b.from_city || b.from || '')} → ${escapeHtml(item.destination_city || b.to_city || b.to || '')} (${escapeHtml(item.departure_time || b.departure_time || b.time || '')})</span>
          <strong style="color:var(--royal);">Seat ${escapeHtml(item.seat_number)}</strong>
        </div>
      `;
    }
    return `
      <div style="font-size:0.88rem; padding:0.35rem 0; border-bottom:1px dashed var(--border); display:flex; justify-content:space-between;">
        <span><strong>${escapeHtml(item.car_model || b.carModel || '2D Car')}</strong> · ${escapeHtml(item.route || b.route || '')} (${escapeHtml(item.seats || (b.seats || []).join(', '))})</span>
        <strong>${formatPrice(item.price || b.total_amount || (b.amount && b.amount.total))}</strong>
      </div>
    `;
  }).join('');

  return `
    <div class="booking-item-card">
      <div class="booking-item-header">
        <div>
          <span class="badge ${bType === 'bus' ? 'badge-seater' : 'badge-sleeper'}">${escapeHtml(bType.toUpperCase())}</span>
          <strong style="font-family:monospace; margin:0 0.45rem;">${escapeHtml(bookingId)}</strong>
          ${b.ticket_number || b.ticketNumber ? `<span style="font-size:0.82rem; color:var(--text-muted);">(${escapeHtml(b.ticket_number || b.ticketNumber)})</span>` : ''}
        </div>
        <span class="badge ${badgeClass}">${escapeHtml(translateStatus(status))}</span>
      </div>
      <div style="margin-bottom:0.85rem;">${itemsHtml}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.65rem; border-top:1px solid var(--border); padding-top:0.75rem;">
        <div>
          <span style="font-size:0.78rem; color:var(--text-muted); display:block;">${escapeHtml(b.payment_method || b.paymentMethod || '')} · ${formatDateTime(b.created_at || b.createdAt)}</span>
          <strong style="font-size:1.2rem; color:var(--royal);">${formatPrice(b.total_amount || (b.amount && b.amount.total) || b.totalAmount || 0)}</strong>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:0.5rem; align-items:center;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="openBookingDetailModal('${escapeHtml(bookingId)}')">${state.lang === 'ur' ? 'تفصیلات' : 'View Details'}</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="viewAuthorizedTicket('${escapeHtml(bookingId)}')">${state.lang === 'ur' ? 'ٹکٹ دیکھیں' : 'View Ticket'}</button>
          ${downloadable
            ? `<button type="button" class="btn btn-primary btn-sm" onclick="downloadVerifiedTicket('${escapeHtml(bookingId)}')">${escapeHtml(t('ticket.downloadVerified'))}</button>`
            : `<button type="button" class="btn btn-secondary btn-sm" disabled style="opacity:0.65; cursor:not-allowed;">${escapeHtml(t('ticket.lockedBtn'))}</button>`}
          ${canCancel ? `<button type="button" class="btn btn-danger btn-sm" onclick="promptCancelTicket('${escapeHtml(b.ticket_number || b.ticketNumber || bookingId)}')">${state.lang === 'ur' ? 'ٹکٹ منسوخ کریں' : 'Cancel Booking'}</button>` : ''}
        </div>
      </div>
    </div>
  `;
}

async function loadMyBookings() {
  const container = document.getElementById('my-bookings-container');
  if (!container) return;
  container.innerHTML = renderSkeletonGrid(2, false);

  try {
    const bookings = await apiCall('/api/bookings/mine', 'GET', null, true);
    if (Array.isArray(bookings)) state.accountBookings = bookings;
    if (!bookings || !bookings.length) {
      container.innerHTML = `<div class="empty-state"><div class="empty-icon"><svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg></div><h3>${state.lang === 'ur' ? 'کوئی بکنگ موجود نہیں' : 'No Bookings Yet'}</h3><button type="button" onclick="navigateTo('rides')" class="btn btn-primary" style="margin-top:0.85rem;">${escapeHtml(t('hero.ctaBus'))}</button></div>`;
      return;
    }
    container.innerHTML = bookings.map((b) => renderBookingCardHtml(b, true)).join('');
  } catch {
    container.innerHTML = '<div class="empty-state">Sign in to view your bookings.</div>';
  }
}

window.promptCancelTicket = async function(ticketNumber) {
  try {
    const res = await apiCall('/api/bookings/cancel', 'POST', { ticketNumber, reason: 'Customer cancelled online' }, true);
    showToast(
      state.lang === 'ur' ? `بکنگ منسوخ کر دی گئی۔ واپسی: ${formatPrice(res.refund_amount)}` : `Cancelled. Refund: ${formatPrice(res.refund_amount)}`,
      'success'
    );
    loadMyBookings();
    if (window.location.hash.startsWith('#account')) {
      loadAccountDashboard(state.accountTab || 'bookings');
    }
  } catch {}
};

// ============================================================================
// 8. Auth & Contact Form Handlers
// ============================================================================
async function performCustomerLogin(email, password, submitBtn = null) {
  if (submitBtn) submitBtn.disabled = true;
  try {
    authEpoch += 1;
    const res = await apiCall('/api/auth/login', 'POST', { email, password });
    state.token = res.token;
    state.authenticated = true;
    state.user = res.user;
    localStorage.setItem('et_token', res.token);
    localStorage.setItem('et_user', JSON.stringify(res.user));
    updateAuthUI();
    closeAuthModal();
    showToast(state.lang === 'ur' ? `خوش آمدید، ${res.user.name}!` : `Welcome back, ${res.user.name}!`, 'success');
    const route = (window.location.hash.slice(1) || '').split('/')[0];
    if (route === 'my-bookings') loadMyBookings();
    if (route === 'account' || route === 'profile') loadAccountDashboard(state.accountTab || 'overview');
  } catch {} finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

async function performCustomerRegister({ name, email, password, phone, cnic, currentAddress }, submitBtn = null) {
  if (!/^[0-9]{5}-[0-9]{7}-[0-9]$/.test(cnic)) {
    showToast(state.lang === 'ur' ? 'شناختی کارڈ نمبر 12345-1234567-1 فارمیٹ میں لکھیں' : 'Invalid CNIC format (12345-1234567-1)', 'error');
    return;
  }
  if (submitBtn) submitBtn.disabled = true;
  try {
    authEpoch += 1;
    const res = await apiCall('/api/auth/register', 'POST', { name, email, password, phone, cnic, currentAddress });
    state.token = res.token;
    state.authenticated = true;
    state.user = res.user;
    localStorage.setItem('et_token', res.token);
    localStorage.setItem('et_user', JSON.stringify(res.user));
    updateAuthUI();
    closeAuthModal();
    showToast(state.lang === 'ur' ? `اکاؤنٹ بن گیا! خوش آمدید ${res.user.name}` : `Account created! Welcome, ${res.user.name}.`, 'success');
    const route = (window.location.hash.slice(1) || '').split('/')[0];
    if (route === 'my-bookings') loadMyBookings();
    if (route === 'account' || route === 'profile') loadAccountDashboard(state.accountTab || 'overview');
  } catch {} finally {
    if (submitBtn) submitBtn.disabled = false;
  }
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  await performCustomerLogin(email, password, e.target.querySelector('button[type="submit"]'));
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  await performCustomerRegister({
    name: document.getElementById('reg-name').value.trim(),
    email: document.getElementById('reg-email').value.trim(),
    password: document.getElementById('reg-password').value,
    phone: document.getElementById('reg-phone').value.trim(),
    cnic: document.getElementById('reg-cnic').value.trim(),
    currentAddress: document.getElementById('reg-address').value.trim(),
  }, e.target.querySelector('button[type="submit"]'));
}

async function handleAccountLoginSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('account-login-email').value.trim();
  const password = document.getElementById('account-login-password').value;
  await performCustomerLogin(email, password, document.getElementById('btn-account-login-submit'));
}

async function handleAccountRegisterSubmit(e) {
  e.preventDefault();
  await performCustomerRegister({
    name: document.getElementById('account-reg-name').value.trim(),
    email: document.getElementById('account-reg-email').value.trim(),
    password: document.getElementById('account-reg-password').value,
    phone: document.getElementById('account-reg-phone').value.trim(),
    cnic: document.getElementById('account-reg-cnic').value.trim(),
    currentAddress: document.getElementById('account-reg-address').value.trim(),
  }, document.getElementById('btn-account-register-submit'));
}

async function handleContactSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('contact-name').value.trim();
  const email = document.getElementById('contact-email').value.trim();
  const message = document.getElementById('contact-message').value.trim();
  try {
    await apiCall('/api/contact', 'POST', { name, email, message });
    showToast(state.lang === 'ur' ? 'آپ کا پیغام بھیج دیا گیا ہے۔ شکریہ!' : 'Message sent! Our team will respond shortly.', 'success');
    document.getElementById('contact-form').reset();
  } catch {}
}

// ============================================================================
// Initialization
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  applyLanguage(state.lang, { skipRender: true });

  // Language switcher buttons
  const langToggleBtn = document.getElementById('lang-toggle-btn');
  const mobileLangBtn = document.getElementById('mobile-lang-btn');
  const toggleLang = () => applyLanguage(state.lang === 'en' ? 'ur' : 'en');
  if (langToggleBtn) langToggleBtn.addEventListener('click', toggleLang);
  if (mobileLangBtn) mobileLangBtn.addEventListener('click', toggleLang);

  // Copy Account Number buttons (delegated so works everywhere including checkout)
  document.addEventListener('click', (e) => {
    const copyBtn = e.target.closest('[data-copy-account]');
    if (copyBtn) {
      e.preventDefault();
      e.stopPropagation();
      copyAccountNumber(copyBtn.getAttribute('data-copy-account'), copyBtn);
    }
  });

  // City swap button
  const swapBtn = document.getElementById('btn-city-swap');
  const fromEl = document.getElementById('search-from');
  const toEl = document.getElementById('search-to');
  if (swapBtn && fromEl && toEl) {
    swapBtn.addEventListener('click', () => {
      const tmp = fromEl.value;
      fromEl.value = toEl.value;
      toEl.value = tmp;
    });
  }

  // CNIC masks
  attachCNICMask(document.getElementById('reg-cnic'));
  attachCNICMask(document.getElementById('account-reg-cnic'));
  attachCNICMask(document.getElementById('car-pass-cnic'));

  // Search & Navigation listeners
  document.getElementById('bus-search-form')?.addEventListener('submit', handleSearchFormSubmit);
  document.getElementById('btn-clear-save-data')?.addEventListener('click', handleClearSaveData);
  document.getElementById('btn-modify-search')?.addEventListener('click', () => navigateTo('home'));
  document.getElementById('btn-search-all-companies')?.addEventListener('click', () => { state.selectedCompanyId = null; executeSearchFromInputs(); });
  document.getElementById('btn-rides-all-companies')?.addEventListener('click', () => { state.selectedCompanyId = null; loadUpcomingRides(); });
  document.getElementById('btn-filter-rides')?.addEventListener('click', loadUpcomingRides);
  document.getElementById('btn-refresh-seats')?.addEventListener('click', () => { if (state.currentSchedule) loadSeatSelection(state.currentSchedule.schedule_id); });
  document.getElementById('btn-back-to-search')?.addEventListener('click', () => navigateTo('rides'));
  document.getElementById('btn-proceed-passengers')?.addEventListener('click', () => navigateTo('payment'));
  document.getElementById('btn-back-to-seats')?.addEventListener('click', () => {
    if (state.currentSchedule) navigateTo(`seats/${state.currentSchedule.schedule_id}`);
    else navigateTo('rides');
  });

  window.addEventListener('focus', () => {
    const route = (window.location.hash.slice(1) || '').split('/')[0];
    if (route === 'seats' && state.currentSchedule) {
      loadSeatSelection(state.currentSchedule.schedule_id, true);
    }
  });

  document.getElementById('passenger-payment-form')?.addEventListener('submit', handlePassengerPaymentSubmit);
  document.querySelectorAll('input[name="payment_method"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      document.querySelectorAll('.payment-method-card').forEach((card) => {
        const inp = card.querySelector('input[name="payment_method"]');
        card.classList.toggle('selected', Boolean(inp && inp.checked));
      });
    });
  });

  // 2D Car section & modal listeners
  document.getElementById('car-filter-form')?.addEventListener('submit', (e) => { e.preventDefault(); loadCars(); });
  document.getElementById('car-route-filter')?.addEventListener('change', loadCars);
  document.getElementById('btn-close-car-modal')?.addEventListener('click', () => document.getElementById('car-modal').classList.remove('open'));
  document.getElementById('car-book-route')?.addEventListener('change', refreshCarModalBookedSeats);
  document.getElementById('car-book-start')?.addEventListener('change', refreshCarModalBookedSeats);
  document.getElementById('car-complete-toggle')?.addEventListener('change', (e) => {
    if (!e.target.checked) state.carSelectedSeats = [];
    updateCarModalPricing();
  });

  document.querySelectorAll('[data-car-seat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const seatNum = Number(btn.getAttribute('data-car-seat'));
      if (state.carReservedSeats.includes(seatNum)) return;
      const completeToggle = document.getElementById('car-complete-toggle');
      if (completeToggle) completeToggle.checked = false;

      if (state.carSelectedSeats.includes(seatNum)) {
        state.carSelectedSeats = state.carSelectedSeats.filter((s) => s !== seatNum);
      } else {
        state.carSelectedSeats.push(seatNum);
      }
      updateCarModalPricing();
    });
  });

  document.getElementById('car-booking-form')?.addEventListener('submit', handleCarBookingSubmit);

  // Secure Ticket Access (Login + Phone OTP + Public Non-PII Reference Check)
  document.getElementById('btn-access-method-login')?.addEventListener('click', () => {
    if (state.token || state.authenticated) navigateTo('my-bookings');
    else openAuthModal('login');
  });
  document.getElementById('find-booking-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    requestPhoneOtpFlow();
  });
  document.getElementById('btn-check-ref-only')?.addEventListener('click', handleCheckRefOnly);
  document.getElementById('btn-resend-otp')?.addEventListener('click', requestPhoneOtpFlow);
  document.getElementById('otp-verify-form')?.addEventListener('submit', handleVerifyOtpSubmit);

  // Auth modal, inline Account auth & Account Dropdown listeners
  document.getElementById('btn-open-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('btn-logout')?.addEventListener('click', handleLogout);
  document.getElementById('btn-close-auth-modal')?.addEventListener('click', closeAuthModal);
  document.getElementById('tab-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('tab-register')?.addEventListener('click', () => openAuthModal('register'));
  document.getElementById('login-form')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('register-form')?.addEventListener('submit', handleRegisterSubmit);
  document.getElementById('acct-tab-login')?.addEventListener('click', () => switchAccountAuthTab('login'));
  document.getElementById('acct-tab-register')?.addEventListener('click', () => switchAccountAuthTab('register'));
  document.getElementById('account-login-form')?.addEventListener('submit', handleAccountLoginSubmit);
  document.getElementById('account-register-form')?.addEventListener('submit', handleAccountRegisterSubmit);
  document.getElementById('contact-form')?.addEventListener('submit', handleContactSubmit);

  initAccountManagement();

  // Mobile menu drawer
  const mobileToggle = document.getElementById('mobile-toggle');
  const mobileNav = document.getElementById('mobile-nav');
  if (mobileToggle && mobileNav) {
    mobileToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      mobileNav.classList.toggle('open');
    });
    document.addEventListener('click', (e) => {
      if (!mobileNav.contains(e.target) && !mobileToggle.contains(e.target)) {
        mobileNav.classList.remove('open');
      }
    });
  }

  initAiAssistant();
  verifyCustomerSession();
  handleRoute();
});

// ============================================================================
// 9. User Profile & Account Management Dashboard
// ============================================================================
const ACCOUNT_TABS = ['overview', 'personal', 'avatar', 'security', 'bookings', 'notifications', 'activity'];

function showAccountFeedback(message, type = 'success') {
  const banner = document.getElementById('account-feedback-banner');
  if (!banner) return;
  if (!message) {
    banner.style.display = 'none';
    banner.textContent = '';
    return;
  }
  banner.className = `account-alert ${type === 'error' ? 'error' : 'success'}`;
  banner.textContent = message;
  banner.style.display = 'block';
}

window.switchAccountTab = function(tabName, enterEditMode = false) {
  const cleanTab = ACCOUNT_TABS.includes(tabName) ? tabName : 'overview';
  state.accountTab = cleanTab;
  showAccountFeedback('');

  document.querySelectorAll('.account-nav-btn[data-account-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-account-tab') === cleanTab);
  });
  ACCOUNT_TABS.forEach((tKey) => {
    const panel = document.getElementById(`account-panel-${tKey}`);
    if (panel) panel.style.display = tKey === cleanTab ? 'block' : 'none';
  });

  if (cleanTab === 'personal') {
    setProfileEditMode(Boolean(enterEditMode));
  }
  if (cleanTab === 'bookings') {
    loadAccountBookings();
  }
};

function setProfileEditMode(editing) {
  state.accountEditing = Boolean(editing);
  const editableIds = ['prof-name', 'prof-phone', 'prof-city', 'prof-dob', 'prof-emergency', 'prof-address'];
  editableIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.readOnly = !editing;
  });
  const genderEl = document.getElementById('prof-gender');
  if (genderEl) genderEl.disabled = !editing;

  const actions = document.getElementById('account-profile-edit-actions');
  if (actions) actions.style.display = editing ? 'flex' : 'none';

  const editBtn = document.getElementById('btn-toggle-profile-edit');
  if (editBtn) editBtn.style.display = editing ? 'none' : 'inline-flex';
}

function populateProfileForm(profile) {
  if (!profile) return;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val || '';
  };
  setVal('prof-name', profile.name);
  setVal('prof-phone', profile.phone);
  setVal('prof-city', profile.city);
  setVal('prof-gender', profile.gender);
  setVal('prof-dob', profile.dateOfBirth ? String(profile.dateOfBirth).slice(0, 10) : '');
  setVal('prof-emergency', profile.emergencyContact);
  setVal('prof-address', profile.currentAddress);
  setVal('prof-cnic', profile.cnic);
  setVal('prof-email-readonly', profile.email);

  const prefs = profile.notificationPreferences || {};
  const emailPref = document.getElementById('pref-booking-email');
  const smsPref = document.getElementById('pref-booking-sms');
  const promoPref = document.getElementById('pref-promo-updates');
  if (emailPref) emailPref.checked = prefs.bookingEmail !== false;
  if (smsPref) smsPref.checked = prefs.bookingSms !== false;
  if (promoPref) promoPref.checked = Boolean(prefs.promoUpdates);
}

function renderAccountDashboard() {
  const profile = state.accountProfile || state.user;
  if (!profile) return;
  const stats = state.accountStats || { totalBookings: 0, upcomingBookings: 0, completedBookings: 0, cancelledBookings: 0, pendingBookings: 0, totalSpent: 0 };

  const avatarHtml = renderAvatarSlotHtml(profile, profile.name || 'U');
  const sidebarAvatar = document.getElementById('account-sidebar-avatar');
  const overviewAvatar = document.getElementById('overview-avatar-box');
  const previewCircle = document.getElementById('avatar-preview-circle');
  if (sidebarAvatar) sidebarAvatar.innerHTML = avatarHtml;
  if (overviewAvatar) overviewAvatar.innerHTML = avatarHtml;
  if (previewCircle && !state.pendingAvatarDataUrl) previewCircle.innerHTML = avatarHtml;

  const setText = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };

  setText('account-sidebar-name', profile.name || 'Passenger');
  setText('account-sidebar-email', profile.email || '');
  setText('overview-full-name', profile.name || 'Passenger');
  setText('overview-status-text', profile.status || 'Active');
  setText('overview-contact-line', `${profile.email || '—'} · ${profile.phone || '—'}`);
  setText(
    'overview-member-since',
    `Member since ${formatDate(profile.createdAt) || 'Recently'} · City: ${profile.city || 'Not set'}`
  );

  setText('stat-total-bookings', String(stats.totalBookings || 0));
  setText('stat-total-spent', `${formatPrice(stats.totalSpent || 0)} confirmed spend`);
  setText('stat-upcoming-bookings', String(stats.upcomingBookings || 0));
  setText('stat-pending-note', `${stats.pendingBookings || 0} pending verification`);
  setText('stat-completed-bookings', String(stats.completedBookings || 0));
  setText('stat-cancelled-note', `${stats.cancelledBookings || 0} cancelled`);

  const kvGrid = document.getElementById('overview-kv-grid');
  if (kvGrid) {
    const items = [
      ['Full Name', profile.name || '—'],
      ['Email Address', `${profile.email || '—'}${profile.emailVerified === false ? ' (Unverified)' : ' (Verified)'}`],
      ['Mobile Number', profile.phone || '—'],
      ['Registration Date', formatDate(profile.createdAt) || '—'],
      ['Account Status', profile.status || 'Active'],
      ['City & Address', [profile.city, profile.currentAddress].filter(Boolean).join(' · ') || 'Not specified'],
      ['Emergency Contact', profile.emergencyContact || 'Not set'],
      ['Verified CNIC', profile.cnic || '—'],
    ];
    kvGrid.innerHTML = items.map(([label, val]) => `
      <div class="account-kv-item">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(val)}</strong>
      </div>
    `).join('');
  }

  populateProfileForm(profile);

  const removeAvatarBtn = document.getElementById('btn-remove-avatar');
  if (removeAvatarBtn) {
    removeAvatarBtn.style.display = profile.avatarUrl ? 'inline-flex' : 'none';
  }

  renderAccountActivityList();
}

function renderAccountActivityList() {
  const listEl = document.getElementById('account-activity-list');
  if (!listEl) return;
  const rows = Array.isArray(state.accountActivity) ? state.accountActivity : [];
  if (!rows.length) {
    listEl.innerHTML = '<p style="font-size:0.86rem; color:var(--text-muted);">No recent security activity recorded yet.</p>';
    return;
  }

  const labelMap = {
    AUTH_LOGIN_SUCCESS: 'Signed in to EasyTravel',
    AUTH_LOGIN_FAILED: 'Failed sign-in attempt',
    ACCOUNT_PROFILE_UPDATED: 'Updated profile details',
    ACCOUNT_EMAIL_CHANGE_REQUESTED: 'Requested email verification code',
    ACCOUNT_EMAIL_CHANGED: 'Email address verified & updated',
    ACCOUNT_PASSWORD_CHANGED: 'Password changed (other sessions signed out)',
    ACCOUNT_PASSWORD_CHANGE_FAILED: 'Password change attempt failed',
    ACCOUNT_AVATAR_UPDATED: 'Profile picture updated',
    ACCOUNT_AVATAR_REMOVED: 'Profile picture removed',
    ACCOUNT_DELETED: 'Account deleted',
  };

  listEl.innerHTML = rows.map((item) => `
    <div class="account-activity-row">
      <div>
        <strong style="color:var(--navy);">${escapeHtml(labelMap[item.eventType] || item.eventType)}</strong>
      </div>
      <span style="color:var(--text-muted); font-size:0.78rem; font-variant-numeric:tabular-nums;">${escapeHtml(formatDateTime(item.createdAt))}</span>
    </div>
  `).join('');
}

function renderAccountBookingsList() {
  const container = document.getElementById('account-bookings-list');
  if (!container) return;
  const filterVal = (document.getElementById('account-bookings-filter')?.value || 'all').toLowerCase();
  const query = (document.getElementById('account-bookings-search')?.value || '').trim().toLowerCase();
  const today = todayPkClient();

  const filtered = (state.accountBookings || []).filter((b) => {
    const status = String(b.bookingStatus || b.ticket_status || b.status || 'Pending Verification');
    const tDate = String(b.travelDate || b.travel_date || b.date || '').slice(0, 10);

    if (filterVal === 'upcoming') {
      if (status === 'Cancelled' || status === 'Rejected' || status === 'Completed' || (tDate && tDate < today)) return false;
    } else if (filterVal === 'completed') {
      if (status !== 'Completed' && !(status === 'Confirmed' && tDate && tDate < today)) return false;
    } else if (filterVal === 'pending') {
      if (!/pending/i.test(status)) return false;
    } else if (filterVal === 'cancelled') {
      if (status !== 'Cancelled' && status !== 'Rejected') return false;
    }

    if (query) {
      const hay = [
        b.bookingRef, b.id, b.ticketNumber, b.route, b.companyName,
        b.operator, b.carModel, (b.seats || []).join(' '),
        ...(b.passengers || []).map((p) => p.name),
      ].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    container.innerHTML = `<div class="empty-state" style="padding:2rem 1rem;"><p>No matching bookings found.</p><button type="button" class="btn btn-primary btn-sm" style="margin-top:0.75rem;" onclick="navigateTo('rides')">Book a Trip</button></div>`;
    return;
  }

  container.innerHTML = filtered.map((b) => {
    const ref = b.bookingRef || b.booking_ref || b.id;
    const status = b.bookingStatus || b.ticket_status || b.status || 'Pending Verification';
    const paymentStatus = b.paymentStatus || (b.paymentVerified ? 'Verified' : 'Pending Verification');
    const seats = Array.isArray(b.seats) ? b.seats.join(', ') : (b.seats || '—');
    const passengerSummary = Array.isArray(b.passengers) && b.passengers.length
      ? b.passengers.map((p) => p.name).filter(Boolean).join(', ')
      : ((b.items && b.items[0] && b.items[0].passenger_name) || 'Passenger');

    return `
      <div class="account-booking-row">
        <div class="account-booking-top">
          <div>
            <strong style="font-family:monospace; font-size:0.96rem; color:var(--navy);">${escapeHtml(ref)}</strong>
            <span class="account-booking-meta" style="margin-left:0.5rem;">${escapeHtml(String(b.bookingType || b.type || 'bus').toUpperCase())} · ${escapeHtml(b.companyName || b.operator || 'EasyTravel')}</span>
          </div>
          <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
            <span class="badge ${getStatusBadgeClass(status)}">${escapeHtml(translateStatus(status))}</span>
          </div>
        </div>
        <div class="account-booking-meta">
          <strong>${escapeHtml(b.route || 'Route')}</strong> · Date: ${escapeHtml(b.travelDate || '—')} · Departure: ${escapeHtml(b.departureTime || '—')}
        </div>
        <div class="account-booking-meta">
          Passenger: <strong>${escapeHtml(passengerSummary)}</strong> · Seat(s): <strong>${escapeHtml(seats)}</strong> · Payment: <strong>${escapeHtml(paymentStatus)}</strong>
        </div>
        <div class="account-booking-bottom">
          <strong style="color:var(--royal); font-size:1.05rem;">${formatPrice(b.totalAmount || b.total_amount || 0)}</strong>
          <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="openBookingDetailModal('${escapeHtml(ref)}')">View Details</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="viewAuthorizedTicket('${escapeHtml(ref)}')">View Ticket</button>
            ${b.downloadable ? `<button type="button" class="btn btn-primary btn-sm" onclick="downloadVerifiedTicket('${escapeHtml(ref)}')">Download</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function loadAccountBookings() {
  const listEl = document.getElementById('account-bookings-list');
  if (listEl && !state.accountBookings.length) {
    listEl.innerHTML = renderSkeletonGrid(2, false);
  }
  try {
    const res = await apiCall('/api/account/bookings', 'GET', null, false, true);
    state.accountBookings = Array.isArray(res && res.bookings) ? res.bookings : [];
    if (res && res.stats) state.accountStats = res.stats;
    renderAccountDashboard();
    renderAccountBookingsList();
  } catch (err) {
    if (err && err.status === 401) {
      clearClientAuthState();
      loadAccountDashboard('overview');
    } else if (listEl) {
      listEl.innerHTML = '<div class="empty-state">Unable to load your bookings right now.</div>';
    }
  }
}

async function loadAccountDashboard(tab = 'overview') {
  const authReq = document.getElementById('account-auth-required');
  const shell = document.getElementById('account-dashboard-shell');

  if (!state.token && !state.authenticated) {
    if (authReq) authReq.style.display = 'block';
    if (shell) shell.style.display = 'none';
    return;
  }

  if (authReq) authReq.style.display = 'none';
  if (shell) shell.style.display = 'block';
  switchAccountTab(tab || state.accountTab || 'overview');

  try {
    const res = await apiCall('/api/account/profile', 'GET', null, false, true);
    if (res && res.profile) {
      state.accountProfile = res.profile;
      state.accountStats = res.stats || null;
      state.accountActivity = Array.isArray(res.activity) ? res.activity : [];
      if (res.user) {
        state.user = res.user;
        state.authenticated = true;
        localStorage.setItem('et_user', JSON.stringify(res.user));
        updateAuthUI();
      }
      renderAccountDashboard();
      if (state.accountTab === 'bookings') {
        loadAccountBookings();
      }
    }
  } catch (err) {
    if (err && err.status === 401) {
      clearClientAuthState();
      if (authReq) authReq.style.display = 'block';
      if (shell) shell.style.display = 'none';
      switchAccountAuthTab('login');
    } else {
      showAccountFeedback((err && err.message) || 'Could not load account details.', 'error');
    }
  }
}

window.openBookingDetailModal = async function(refId) {
  const modal = document.getElementById('booking-detail-modal');
  const bodyEl = document.getElementById('booking-detail-body');
  const titleEl = document.getElementById('booking-detail-title');
  if (!modal || !bodyEl) return;

  let b = (state.accountBookings || []).find((x) => x.bookingRef === refId || x.booking_ref === refId || x.id === refId) || null;
  if (!b && (state.token || state.authenticated)) {
    try {
      const res = await apiCall('/api/account/bookings', 'GET', null, false, true);
      if (res && Array.isArray(res.bookings)) {
        state.accountBookings = res.bookings;
        b = res.bookings.find((x) => x.bookingRef === refId || x.id === refId) || null;
      }
    } catch {}
  }

  if (!b) {
    viewAuthorizedTicket(refId);
    return;
  }

  const ref = b.bookingRef || b.booking_ref || b.id;
  const status = b.bookingStatus || b.ticket_status || b.status || 'Pending Verification';
  const paymentStatus = b.paymentStatus || (b.paymentVerified ? 'Verified' : 'Pending Verification');
  const passengers = Array.isArray(b.passengers) ? b.passengers : [];
  const seats = Array.isArray(b.seats) ? b.seats.join(', ') : (b.seats || '—');

  if (titleEl) titleEl.textContent = `Booking ${ref}`;
  bodyEl.innerHTML = `
    <div class="account-kv-grid" style="margin-bottom:1rem;">
      <div class="account-kv-item"><span>Booking Reference</span><strong>${escapeHtml(ref)}</strong></div>
      <div class="account-kv-item"><span>Ticket Number</span><strong>${escapeHtml(b.ticketNumber || b.ticket_number || 'Pending')}</strong></div>
      <div class="account-kv-item"><span>Route</span><strong>${escapeHtml(b.route || '—')}</strong></div>
      <div class="account-kv-item"><span>Company / Vehicle</span><strong>${escapeHtml(b.companyName || b.operator || 'EasyTravel')}</strong></div>
      <div class="account-kv-item"><span>Travel Date</span><strong>${escapeHtml(b.travelDate || b.travel_date || '—')}</strong></div>
      <div class="account-kv-item"><span>Departure Time</span><strong>${escapeHtml(b.departureTime || b.departure_time || '—')}</strong></div>
      <div class="account-kv-item"><span>Booking Status</span><strong>${escapeHtml(translateStatus(status))}</strong></div>
      <div class="account-kv-item"><span>Payment Status</span><strong>${escapeHtml(paymentStatus)} (${escapeHtml(b.paymentMethod || b.payment_method || 'EasyPaisa')})</strong></div>
      <div class="account-kv-item"><span>Seat Number(s)</span><strong>${escapeHtml(seats)}</strong></div>
      <div class="account-kv-item"><span>Total Fare</span><strong style="color:var(--royal);">${formatPrice(b.totalAmount || b.total_amount || 0)}</strong></div>
    </div>
    ${passengers.length ? `
      <div style="margin-bottom:1rem;">
        <h4 style="font-size:0.92rem; margin-bottom:0.5rem;">Passenger Manifest</h4>
        ${passengers.map((p) => `
          <div style="display:flex; justify-content:space-between; font-size:0.86rem; padding:0.45rem 0; border-bottom:1px dashed var(--border);">
            <span><strong>${escapeHtml(p.name || 'Passenger')}</strong>${p.cnic ? ` · ${escapeHtml(p.cnic)}` : ''}</span>
            <strong style="color:var(--royal);">${escapeHtml(p.seatId || p.seat || '')}</strong>
          </div>
        `).join('')}
      </div>
    ` : ''}
    <div style="display:flex; flex-wrap:wrap; justify-content:flex-end; gap:0.55rem;">
      <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('booking-detail-modal').classList.remove('open'); viewAuthorizedTicket('${escapeHtml(ref)}');">View Full E-Ticket</button>
      ${b.downloadable ? `<button type="button" class="btn btn-primary btn-sm" onclick="downloadVerifiedTicket('${escapeHtml(ref)}')">Download Verified Ticket</button>` : ''}
    </div>
  `;
  modal.classList.add('open');
};

function compressAvatarToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!file || !allowedMimes.includes(String(file.type || '').toLowerCase())) {
      reject(new Error('Only JPG, PNG, and WebP images are permitted.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('Please select an image smaller than 5 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      // Check fast canvas resize to keep avatar compact (< 2 MB cleanly)
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const maxDim = 420;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx2d = canvas.getContext('2d');
        if (!ctx2d) {
          resolve(rawDataUrl);
          return;
        }
        ctx2d.drawImage(img, 0, 0, w, h);
        const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outMime, 0.86));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function initAccountManagement() {
  // Header Account Dropdown toggle
  const trigger = document.getElementById('account-menu-trigger');
  const dropdown = document.getElementById('account-menu-dropdown');
  if (trigger && dropdown) {
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !dropdown.classList.contains('open');
      dropdown.classList.toggle('open', willOpen);
      dropdown.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!dropdown.contains(e.target) && !trigger.contains(e.target)) {
        closeAccountMenuDropdown();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAccountMenuDropdown();
    });
    dropdown.querySelectorAll('[data-account-link]').forEach((item) => {
      item.addEventListener('click', () => closeAccountMenuDropdown());
    });
  }

  // Sidebar tab buttons
  document.querySelectorAll('.account-nav-btn[data-account-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-account-tab');
      navigateTo(`account/${tab}`);
    });
  });

  document.getElementById('account-refresh-btn')?.addEventListener('click', () => loadAccountDashboard(state.accountTab));

  // Show/hide password controls
  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-pw');
      const input = document.getElementById(targetId);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
  });

  // Edit Personal Info mode & save
  document.getElementById('btn-toggle-profile-edit')?.addEventListener('click', () => setProfileEditMode(true));
  document.getElementById('btn-cancel-profile-edit')?.addEventListener('click', () => {
    populateProfileForm(state.accountProfile || state.user);
    setProfileEditMode(false);
    showAccountFeedback('');
  });

  document.getElementById('account-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('btn-save-profile');
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
    }
    showAccountFeedback('');
    try {
      const payload = {
        name: document.getElementById('prof-name').value.trim(),
        phone: document.getElementById('prof-phone').value.trim(),
        city: document.getElementById('prof-city').value.trim(),
        gender: document.getElementById('prof-gender').value,
        dateOfBirth: document.getElementById('prof-dob').value.trim(),
        emergencyContact: document.getElementById('prof-emergency').value.trim(),
        currentAddress: document.getElementById('prof-address').value.trim(),
      };
      const res = await apiCall('/api/account/profile', 'PATCH', payload, true, true);
      state.accountProfile = res.profile;
      if (res.user) {
        state.user = res.user;
        localStorage.setItem('et_user', JSON.stringify(res.user));
        updateAuthUI();
      }
      renderAccountDashboard();
      setProfileEditMode(false);
      showAccountFeedback(res.message || 'Personal information updated successfully.', 'success');
      showToast('Profile changes saved', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Failed to save profile changes.', 'error');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = t('account.saveChangesBtn');
      }
    }
  });

  // Two-step Email verification workflow
  document.getElementById('account-email-request-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-request-email-change');
    const newEmail = document.getElementById('email-change-new').value.trim();
    const currentPassword = document.getElementById('email-change-password').value;
    if (btn) btn.disabled = true;
    showAccountFeedback('');
    try {
      const res = await apiCall('/api/account/email/request', 'POST', { newEmail, currentPassword }, true, true);
      const box = document.getElementById('email-verify-step-box');
      const hint = document.getElementById('email-verify-hint');
      if (box) box.style.display = 'block';
      if (hint) {
        hint.textContent = res.verificationCode
          ? `Verification code for ${res.pendingEmail}: ${res.verificationCode} (expires in 15 minutes)`
          : `Enter the 6-digit verification code sent for ${res.pendingEmail}.`;
      }
      showAccountFeedback('Email verification challenge generated. Enter the 6-digit code below to confirm.', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Unable to start email verification.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('account-email-confirm-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-confirm-email-change');
    const verificationCode = document.getElementById('email-verify-code').value.trim();
    if (btn) btn.disabled = true;
    showAccountFeedback('');
    try {
      const res = await apiCall('/api/account/email/confirm', 'POST', { verificationCode }, true, true);
      if (res.token) {
        state.token = res.token;
        localStorage.setItem('et_token', res.token);
      }
      if (res.profile) state.accountProfile = res.profile;
      if (res.user) {
        state.user = res.user;
        localStorage.setItem('et_user', JSON.stringify(res.user));
        updateAuthUI();
      }
      renderAccountDashboard();
      document.getElementById('account-email-request-form')?.reset();
      document.getElementById('account-email-confirm-form')?.reset();
      const box = document.getElementById('email-verify-step-box');
      if (box) box.style.display = 'none';
      showAccountFeedback('Email address verified and updated.', 'success');
      showToast('Email address updated', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Email verification failed.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Change Password
  document.getElementById('account-password-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('sec-current-pw').value;
    const newPassword = document.getElementById('sec-new-pw').value;
    const confirmPassword = document.getElementById('sec-confirm-pw').value;

    if (newPassword !== confirmPassword) {
      showAccountFeedback('New password and confirm password do not match.', 'error');
      return;
    }

    const btn = document.getElementById('btn-change-password');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Updating...';
    }
    showAccountFeedback('');
    try {
      const res = await apiCall('/api/account/password', 'POST', { currentPassword, newPassword, confirmPassword }, true, true);
      if (res.token) {
        state.token = res.token;
        localStorage.setItem('et_token', res.token);
      }
      document.getElementById('account-password-form')?.reset();
      showAccountFeedback(res.message || 'Password updated. All other sessions have been signed out.', 'success');
      showToast('Password updated', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Unable to update password.', 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = t('account.updatePasswordBtn');
      }
    }
  });

  // Profile Picture upload / preview / remove
  const fileInput = document.getElementById('avatar-file-input');
  const uploadBtn = document.getElementById('btn-upload-avatar');
  const cancelPreviewBtn = document.getElementById('btn-cancel-avatar-preview');
  const previewCircle = document.getElementById('avatar-preview-circle');
  const metaLabel = document.getElementById('avatar-file-meta');

  const resetAvatarPicker = () => {
    state.pendingAvatarDataUrl = '';
    state.pendingAvatarFileName = '';
    if (fileInput) fileInput.value = '';
    if (uploadBtn) uploadBtn.disabled = true;
    if (cancelPreviewBtn) cancelPreviewBtn.style.display = 'none';
    if (metaLabel) metaLabel.textContent = 'No unsaved photo selected';
    if (previewCircle) {
      const prof = state.accountProfile || state.user;
      previewCircle.innerHTML = renderAvatarSlotHtml(prof, (prof && prof.name) || 'U');
    }
  };

  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      resetAvatarPicker();
      return;
    }
    try {
      const dataUrl = await compressAvatarToDataUrl(file);
      state.pendingAvatarDataUrl = dataUrl;
      state.pendingAvatarFileName = file.name || 'avatar.jpg';
      if (previewCircle) {
        previewCircle.innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Avatar preview">`;
      }
      if (uploadBtn) uploadBtn.disabled = false;
      if (cancelPreviewBtn) cancelPreviewBtn.style.display = 'inline-flex';
      if (metaLabel) metaLabel.textContent = `Preview ready (${file.name}) · Click Save Profile Picture`;
      showAccountFeedback('');
    } catch (err) {
      resetAvatarPicker();
      showAccountFeedback((err && err.message) || 'Invalid image file selected.', 'error');
    }
  });

  cancelPreviewBtn?.addEventListener('click', resetAvatarPicker);

  uploadBtn?.addEventListener('click', async () => {
    if (!state.pendingAvatarDataUrl) return;
    uploadBtn.disabled = true;
    uploadBtn.textContent = 'Uploading...';
    showAccountFeedback('');
    try {
      const res = await apiCall('/api/account/avatar', 'POST', {
        dataUrl: state.pendingAvatarDataUrl,
        fileName: state.pendingAvatarFileName,
      }, true, true);
      if (res.profile) state.accountProfile = res.profile;
      if (res.user) {
        state.user = res.user;
        localStorage.setItem('et_user', JSON.stringify(res.user));
        updateAuthUI();
      }
      resetAvatarPicker();
      renderAccountDashboard();
      showAccountFeedback('Profile picture updated successfully.', 'success');
      showToast('Profile picture updated', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Failed to upload profile picture.', 'error');
    } finally {
      uploadBtn.textContent = t('account.savePhotoBtn');
      uploadBtn.disabled = !state.pendingAvatarDataUrl;
    }
  });

  document.getElementById('btn-remove-avatar')?.addEventListener('click', async () => {
    showAccountFeedback('');
    try {
      const res = await apiCall('/api/account/avatar', 'DELETE', null, true, true);
      if (res.profile) state.accountProfile = res.profile;
      if (res.user) {
        state.user = res.user;
        localStorage.setItem('et_user', JSON.stringify(res.user));
        updateAuthUI();
      }
      resetAvatarPicker();
      renderAccountDashboard();
      showAccountFeedback('Profile picture removed.', 'success');
      showToast('Profile picture removed', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Could not remove picture.', 'error');
    }
  });

  // Dedicated Logout triggers inside Account Dashboard (sidebar + security card)
  document.querySelectorAll('[data-account-action="logout"]').forEach((btn) => {
    btn.addEventListener('click', handleLogout);
  });

  // Bookings search & filter inside profile
  document.getElementById('account-bookings-search')?.addEventListener('input', renderAccountBookingsList);
  document.getElementById('account-bookings-filter')?.addEventListener('change', renderAccountBookingsList);
  document.getElementById('btn-close-booking-detail')?.addEventListener('click', () => {
    document.getElementById('booking-detail-modal')?.classList.remove('open');
  });

  // Notification preferences form
  document.getElementById('account-notif-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('btn-save-notifs');
    if (btn) btn.disabled = true;
    showAccountFeedback('');
    try {
      const res = await apiCall('/api/account/profile', 'PATCH', {
        notificationPreferences: {
          bookingEmail: Boolean(document.getElementById('pref-booking-email')?.checked),
          bookingSms: Boolean(document.getElementById('pref-booking-sms')?.checked),
          promoUpdates: Boolean(document.getElementById('pref-promo-updates')?.checked),
        },
      }, true, true);
      if (res.profile) state.accountProfile = res.profile;
      showAccountFeedback('Notification preferences saved.', 'success');
      showToast('Preferences saved', 'success');
    } catch (err) {
      showAccountFeedback((err && err.message) || 'Failed to update preferences.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Delete Account modal
  const deleteModal = document.getElementById('delete-account-modal');
  document.getElementById('btn-open-delete-account')?.addEventListener('click', () => {
    document.getElementById('delete-account-form')?.reset();
    deleteModal?.classList.add('open');
  });
  document.getElementById('btn-close-delete-modal')?.addEventListener('click', () => deleteModal?.classList.remove('open'));
  document.getElementById('btn-cancel-delete-modal')?.addEventListener('click', () => deleteModal?.classList.remove('open'));

  document.getElementById('delete-account-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('delete-acct-password').value;
    const confirmationText = document.getElementById('delete-acct-confirm').value.trim();
    const btn = document.getElementById('btn-confirm-delete-account');
    if (btn) btn.disabled = true;
    try {
      const res = await apiCall('/api/account/delete', 'POST', { currentPassword, confirmationText }, true, true);
      deleteModal?.classList.remove('open');
      clearClientAuthState();
      showToast(res.message || 'Your account has been permanently deleted.', 'success');
      navigateTo('home');
    } catch (err) {
      showToast((err && err.message) || 'Unable to delete account.', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

// ============================================================================
// AI Travel Concierge Drawer (Server-side Groq + Catalog Fallback)
// ============================================================================
function initAiAssistant() {
  const launcher = document.getElementById('et-ai-launcher');
  const drawer = document.getElementById('et-ai-drawer');
  const closeBtn = document.getElementById('et-ai-close');
  const form = document.getElementById('et-ai-form');
  const input = document.getElementById('et-ai-input');
  const messagesEl = document.getElementById('et-ai-messages');
  const sendBtn = document.getElementById('et-ai-send');
  if (!launcher || !drawer || !messagesEl) return;

  const appendBubble = (role, text) => {
    const bubble = document.createElement('div');
    bubble.className = `ai-msg ${role === 'user' ? 'user' : 'assistant'}`;
    bubble.textContent = text;
    messagesEl.appendChild(bubble);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return bubble;
  };

  if (messagesEl.children.length === 0) {
    appendBubble('assistant', t('ai.welcome'));
  }

  const setOpen = (open) => {
    drawer.classList.toggle('open', open);
    launcher.setAttribute('aria-expanded', open ? 'true' : 'false');
    drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    if (open && input) setTimeout(() => input.focus(), 60);
  };

  launcher.addEventListener('click', () => {
    setOpen(!drawer.classList.contains('open'));
  });
  closeBtn?.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer.classList.contains('open')) setOpen(false);
  });

  let sending = false;
  async function sendMessage(rawText) {
    const msg = String(rawText || '').trim();
    if (!msg || sending) return;
    sending = true;
    if (sendBtn) sendBtn.disabled = true;

    appendBubble('user', msg);
    const pendingBubble = appendBubble('assistant', t('ai.thinking'));

    try {
      const res = await apiCall(
        '/api/ai/chat',
        'POST',
        { message: msg, history: state.aiHistory.slice(-6) },
        false,
        true,
      );
      const reply = (res && res.reply) ? String(res.reply) : t('ai.welcome');
      pendingBubble.textContent = reply;
      state.aiHistory.push({ role: 'user', content: msg }, { role: 'assistant', content: reply });
      if (state.aiHistory.length > 12) state.aiHistory = state.aiHistory.slice(-12);
    } catch (err) {
      pendingBubble.textContent = (err && err.message) || (state.lang === 'ur'
        ? 'اس وقت جواب دستیاب نہیں ہے۔ براہ کرم دوبارہ کوشش کریں۔'
        : 'Unable to fetch travel guidance right now. Please try again.');
    } finally {
      sending = false;
      if (sendBtn) sendBtn.disabled = false;
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    sendMessage(text);
  });

  document.querySelectorAll('[data-ai-prompt-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-ai-prompt-key');
      if (!drawer.classList.contains('open')) setOpen(true);
      sendMessage(t(key));
    });
  });
}

