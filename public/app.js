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
    'search.date': 'Travel Date',
    'search.busType': 'Bus Type',
    'search.anyType': 'All Bus Types',
    'search.departure': 'Departure Time',
    'search.anyTime': 'All Departures',
    'search.submit': 'Search Buses',
    'search.clearData': 'Reset Session',

    'bus.typeBusiness': 'Business Class',
    'bus.typeSleeper': 'Sleeper Bus',
    'bus.timeMorning': 'Morning · 7:30 AM',
    'bus.timeEvening': 'Evening · 4:30 PM',
    'bus.sectionTitle': 'Bus Booking · Quetta → Khuzdar → Karachi',
    'bus.sectionSub': 'Business Class & Sleeper Coaches departing daily at Morning (7:30 AM) and Evening (4:30 PM).',
    'bus.viewDepartures': 'Select Bus & Seats →',
    'bus.pageTitle': 'Bus Booking · Quetta → Khuzdar → Karachi',
    'bus.pageSub': 'Select Business Class or Sleeper Bus at Morning (7:30 AM) or Evening (4:30 PM), then choose your seats.',
    'bus.filterBtn': 'Filter Coaches',
    'bus.scheduledHeading': 'Scheduled Bus Departures',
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

    'searchResults.title': 'Available Bus Departures',
    'searchResults.modify': 'Modify Search',

    'step.1': '1. Search',
    'step.2': '2. Select Seats',
    'step.3': '3. Passenger & Pay',
    'step.4': '4. Confirmation',

    'seats.title': 'Select Your Bus Seats',
    'seats.subtitle': 'Select up to 6 seats. Live seat map blocks already reserved seats.',
    'seats.back': '← Back',
    'seats.timerText': 'Your selected seats are reserved for this checkout session. Complete within 10 minutes.',
    'seats.driverCabin': "Driver's Cabin",
    'seats.frontOfBus': 'FRONT OF BUS',
    'seats.avail': 'Available',
    'seats.selected': 'Selected',
    'seats.held': 'Held',
    'seats.booked': 'Booked',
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
    'car.departureBanner': '⏱️ Departure time is not fixed. The journey will be scheduled once the vehicle is fully booked.',
    'car.luggageBadge': '🧳 1 Luggage Item Per Passenger · Max 4 Passengers',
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
  },
  ur: {
    'brand.tagline': 'آسان سفر۔ ہر منزل تک رسائی۔',
    'nav.home': 'ہوم',
    'nav.bus': 'بس بکنگ',
    'nav.car': 'کار بکنگ',
    'nav.findBooking': 'بکنگ تلاش کریں',
    'nav.myBookings': 'میری بکنگز',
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
    'search.date': 'سفر کی تاریخ',
    'search.busType': 'بس کی قسم',
    'search.anyType': 'تمام بسیں',
    'search.departure': 'روانگی کا وقت',
    'search.anyTime': 'تمام اوقات',
    'search.submit': 'بسیں تلاش کریں',
    'search.clearData': 'سیشن ری سیٹ کریں',

    'bus.typeBusiness': 'بزنس کلاس',
    'bus.typeSleeper': 'سلیپر بس',
    'bus.timeMorning': 'صبح · 7:30 AM',
    'bus.timeEvening': 'شام · 4:30 PM',
    'bus.sectionTitle': 'بس بکنگ · کوئٹہ → خضدار → کراچی',
    'bus.sectionSub': 'روزانہ صبح 7:30 بجے اور شام 4:30 بجے بزنس کلاس اور سلیپر کوچز کی روانگی۔',
    'bus.viewDepartures': 'بس اور سیٹ منتخب کریں ←',
    'bus.pageTitle': 'بس بکنگ · کوئٹہ → خضدار → کراچی',
    'bus.pageSub': 'صبح 7:30 بجے یا شام 4:30 بجے کے لیے بزنس کلاس یا سلیپر بس منتخب کریں اور اپنی سیٹ بک کریں۔',
    'bus.filterBtn': 'فلٹر کریں',
    'bus.scheduledHeading': 'شیڈول شدہ بس روانگی',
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

    'searchResults.title': 'دستیاب بس روانگی',
    'searchResults.modify': 'تلاش تبدیل کریں',

    'step.1': '1. تلاش',
    'step.2': '2. سیٹ منتخب کریں',
    'step.3': '3. مسافر اور ادائیگی',
    'step.4': '4. تصدیق',

    'seats.title': 'اپنی بس سیٹ منتخب کریں',
    'seats.subtitle': 'زیادہ سے زیادہ 6 سیٹیں منتخب کریں۔ پہلے سے بک شدہ سیٹیں بند ہیں۔',
    'seats.back': 'واپس ←',
    'seats.timerText': 'آپ کی منتخب سیٹیں محفوظ ہیں۔ براہ کرم 10 منٹ میں بکنگ مکمل کریں۔',
    'seats.driverCabin': 'ڈرائیور کیبن',
    'seats.frontOfBus': 'بس کا اگلا حصہ',
    'seats.avail': 'دستیاب',
    'seats.selected': 'منتخب کردہ',
    'seats.held': 'عارضی محفوظ',
    'seats.booked': 'بک شدہ',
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
    'car.departureBanner': '⏱️ روانگی کا وقت مقرر نہیں ہے۔ گاڑی مکمل بک ہونے پر سفر کا وقت طے کیا جائے گا۔',
    'car.luggageBadge': '🧳 فی مسافر ایک سامان · زیادہ سے زیادہ 4 مسافر',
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
  },
};

// ============================================================================
// State Management
// ============================================================================
const state = {
  lang: localStorage.getItem('et_lang') || 'en',
  token: localStorage.getItem('et_token') || null,
  user: null,
  currentSchedule: null,
  seatMap: null,
  selectedSeats: [],
  busIdempotencyKey: null,
  countdownInterval: null,
  countdownSeconds: 600,
  lastBooking: null,
  currentCar: null,
  carSelectedSeats: [], // [1..4]
  carReservedSeats: [], // [1..4]
  otpAccessTokens: {},
  otpChallenge: null,
  otpExpiryInterval: null,
  otpCooldownInterval: null,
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

function applyLanguage(lang) {
  state.lang = lang === 'ur' ? 'ur' : 'en';
  localStorage.setItem('et_lang', state.lang);
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ur' ? 'rtl' : 'ltr';

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    if (key === 'hero.title') el.innerHTML = val;
    else el.textContent = val;
  });

  const enLabel = document.getElementById('lang-label-en');
  const urLabel = document.getElementById('lang-label-ur');
  if (enLabel && urLabel) {
    enLabel.classList.toggle('lang-badge-active', state.lang === 'en');
    urLabel.classList.toggle('lang-badge-active', state.lang === 'ur');
  }

  // Re-render current active view data if visible
  updateAuthUI();
  updateCarModalPricing();
  const route = (window.location.hash.slice(1) || 'home').split('/')[0];
  if (route === 'home') loadPopularRoutesPreview();
  if (route === 'rides') loadUpcomingRides();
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

    const icon = type === 'error' ? '⚠️' : '✅';
    toast.innerHTML = `
      <div style="display: flex; align-items: flex-start; gap: 0.55rem; flex: 1;">
        <span style="font-size: 1.05rem;">${icon}</span>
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
  if (requireAuth && !state.token) {
    openAuthModal('login');
    throw new Error(state.lang === 'ur' ? 'براہ کرم لاگ ان کریں' : 'Please sign in to proceed');
  }

  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
  if (extraHeaders && typeof extraHeaders === 'object') {
    Object.assign(headers, extraHeaders);
  }

  const options = { method, headers };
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

// ============================================================================
// Navigation & Hash Routing
// ============================================================================
function navigateTo(hash) {
  window.location.hash = hash;
}

function handleRoute() {
  const fullHash = window.location.hash.slice(1) || 'home';
  const [route, param] = fullHash.split('/');

  const mobileNav = document.getElementById('mobile-nav');
  if (mobileNav) mobileNav.classList.remove('open');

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

  switch (route) {
    case 'home':
      loadPopularRoutesPreview();
      restoreLastSearch();
      break;
    case 'popular':
      loadPopularRoutesFull();
      break;
    case 'search':
      executeSearchFromInputs();
      break;
    case 'rides':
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
      if (!state.token) {
        const container = document.getElementById('my-bookings-container');
        if (container) {
          container.innerHTML = `<div class="empty-state"><div class="empty-icon">🎟️</div><h3>${escapeHtml(t('nav.login'))}</h3><p>${escapeHtml(t('myBookings.subtitle'))}</p><button type="button" onclick="openAuthModal('login')" class="btn btn-primary" style="margin-top:0.9rem;">${escapeHtml(t('auth.signIn'))}</button></div>`;
        }
        openAuthModal('login');
      } else {
        loadMyBookings();
      }
      break;
    default:
      break;
  }
}

window.addEventListener('hashchange', handleRoute);

// ============================================================================
// Auth & Header Profile
// ============================================================================
function updateAuthUI() {
  const guestBox = document.getElementById('auth-guest');
  const userBox = document.getElementById('auth-logged-in');
  const userDisplay = document.getElementById('user-display-name');
  const mobileLoginBtn = document.getElementById('mobile-login-btn');

  if (state.token && state.user) {
    if (guestBox) guestBox.style.display = 'none';
    if (userBox) userBox.style.display = 'flex';
    if (userDisplay) userDisplay.textContent = state.user.name || 'User';
    if (mobileLoginBtn) {
      mobileLoginBtn.textContent = `${t('nav.logout')} (${(state.user.name || 'User').split(' ')[0]})`;
      mobileLoginBtn.onclick = handleLogout;
    }
  } else {
    if (guestBox) guestBox.style.display = 'block';
    if (userBox) userBox.style.display = 'none';
    if (mobileLoginBtn) {
      mobileLoginBtn.textContent = t('nav.login');
      mobileLoginBtn.onclick = () => openAuthModal('login');
    }
  }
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

function handleLogout() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('et_token');
  localStorage.removeItem('et_user');
  updateAuthUI();
  showToast(state.lang === 'ur' ? 'آپ لاگ آؤٹ ہو گئے ہیں۔' : 'You have been signed out.', 'success');
  if (window.location.hash === '#my-bookings') navigateTo('home');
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
  state.user = null;
  state.selectedSeats = [];
  state.currentSchedule = null;
  clearSeatTimer();
  updateAuthUI();
  showToast(state.lang === 'ur' ? 'مقامی ڈیٹا صاف کر دیا گیا ہے۔' : 'Session data cleared.', 'success');
  navigateTo('home');
}

async function loadPopularRoutesPreview() {
  const container = document.getElementById('home-popular-routes');
  if (!container) return;

  try {
    const routes = await apiCall('/api/routes/popular', 'GET', null, false, true);
    const list = (routes || []).slice(0, 4);
    if (!list.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><p>${escapeHtml(t('bus.sectionSub'))}</p></div>`;
      return;
    }

    container.innerHTML = list.map((r) => renderPopularCard(r)).join('');
  } catch {
    container.innerHTML = '';
  }
}

async function loadPopularRoutesFull() {
  const container = document.getElementById('popular-routes-grid');
  if (!container) return;
  container.innerHTML = '<div class="spinner"></div>';
  try {
    const routes = await apiCall('/api/routes/popular', 'GET', null, false, true);
    container.innerHTML = (routes || []).map((r) => renderPopularCard(r)).join('');
  } catch {
    container.innerHTML = '<div class="empty-state">Unable to load routes.</div>';
  }
}

function renderPopularCard(r) {
  const isSleeper = r.category === 'Sleeper';
  const imgUrl = isSleeper ? '/assets/images/sleeper-bus.jpg' : '/assets/images/business-bus.jpg';
  const typeLabel = isSleeper ? t('bus.typeSleeper') : t('bus.typeBusiness');
  const selectLabel = state.lang === 'ur' ? 'سیٹ منتخب کریں' : 'Select Seats';

  return `
    <div class="route-card" onclick="selectPopularRoute('${escapeHtml(r.from)}', '${escapeHtml(r.to)}', '${escapeHtml(r.category || 'Any')}', '${escapeHtml(r.departure_time || 'Any')}')">
      <img class="route-card-img" src="${escapeHtml(r.image || imgUrl)}" alt="${escapeHtml(r.from)} to ${escapeHtml(r.to)}" onerror="this.src='${imgUrl}'">
      <div class="route-card-body">
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-bottom:0.5rem;">
          <span class="badge ${isSleeper ? 'badge-sleeper' : 'badge-seater'}">${escapeHtml(typeLabel)}</span>
          <span class="badge badge-layout">${escapeHtml(r.departure_time || '07:30 AM')}</span>
        </div>
        <div class="route-cities">
          <span>${escapeHtml(r.from)}</span>
          <span style="color: var(--gold-hover);">→</span>
          <span>${escapeHtml(r.via || 'Khuzdar')}</span>
          <span style="color: var(--gold-hover);">→</span>
          <span>${escapeHtml(r.to)}</span>
        </div>
        <p class="route-meta">${escapeHtml(r.operator)} · ${escapeHtml(r.layout || 'Standard')}</p>
        <div class="route-footer">
          <div>
            <span class="price-sub">${state.lang === 'ur' ? 'کرایہ' : 'Ticket Fare'}</span>
            <span class="price-tag">${formatPrice(r.price)}</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm">${escapeHtml(selectLabel)}</button>
        </div>
      </div>
    </div>
  `;
}

window.selectPopularRoute = function(from, to, category, time) {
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

  navigateTo('search');
};

// ============================================================================
// 2. Search Results & Bus Booking Page
// ============================================================================
async function executeSearchFromInputs() {
  const container = document.getElementById('search-results-container');
  const summaryEl = document.getElementById('search-results-summary');
  if (!container) return;

  const from = document.getElementById('search-from')?.value || 'Quetta';
  const to = document.getElementById('search-to')?.value || 'Karachi';
  const date = document.getElementById('search-date')?.value || todayPkClient();
  const category = document.getElementById('search-category')?.value || 'Any';
  const time = document.getElementById('search-time')?.value || 'Any';

  if (summaryEl) {
    summaryEl.textContent = `${from} → Khuzdar → ${to} · ${formatDate(date)}`;
  }

  container.innerHTML = '<div class="spinner"></div>';

  try {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (date) params.set('date', date);
    if (category) params.set('category', category);
    if (time) params.set('time', time);

    const trips = await apiCall(`/api/trips/search?${params.toString()}`);
    if (!trips || !trips.length) {
      container.innerHTML = `<div class="empty-state"><div class="empty-icon">🚌</div><h3>No Coaches Available</h3><button type="button" onclick="navigateTo('home')" class="btn btn-primary" style="margin-top:0.85rem;">${escapeHtml(t('common.backHome'))}</button></div>`;
      return;
    }

    container.innerHTML = trips.map((trip) => renderTripCardHtml(trip, date)).join('');
  } catch {
    container.innerHTML = '<div class="empty-state">Unable to load schedules.</div>';
  }
}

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
  if (!tripsContainer) return;

  const date = document.getElementById('rides-date')?.value || todayPkClient();
  const category = document.getElementById('rides-type')?.value || 'Any';
  const time = document.getElementById('rides-time')?.value || 'Any';

  tripsContainer.innerHTML = '<div class="spinner"></div>';

  try {
    const params = new URLSearchParams();
    if (category && category !== 'Any') params.set('category', category);
    if (time && time !== 'Any') params.set('time', time);

    const trips = await apiCall(`/api/trips/search?${params.toString()}`, 'GET', null, false, true);
    const list = trips || [];

    if (!list.length) {
      tripsContainer.innerHTML = '<div class="empty-state"><h3>No matching departures</h3></div>';
      return;
    }

    tripsContainer.innerHTML = list.map((trip) => renderTripCardHtml(trip, date)).join('');
  } catch {
    tripsContainer.innerHTML = '<div class="empty-state">Unable to load coaches.</div>';
  }
}

function renderTripCardHtml(trip, travelDate) {
  const isSleeper = trip.category === 'Sleeper';
  const typeLabel = isSleeper ? t('bus.typeSleeper') : t('bus.typeBusiness');
  const availLabel = state.lang === 'ur' ? `${trip.seats_available} سیٹیں دستیاب` : `${trip.seats_available} Seats Available`;
  const fareLabel = state.lang === 'ur' ? 'ٹکٹ کرایہ' : 'Ticket Fare';
  const btnText = state.lang === 'ur' ? 'سیٹ منتخب کریں ←' : 'Select Seats →';

  return `
    <div class="trip-card">
      <div>
        <div class="trip-operator">
          <span class="trip-operator-name">${escapeHtml(trip.operator)}</span>
          <span class="trip-bus-name">· ${escapeHtml(trip.bus_name)}</span>
          <span class="badge ${isSleeper ? 'badge-sleeper' : 'badge-seater'}">${escapeHtml(typeLabel)}</span>
          <span class="badge badge-layout">${escapeHtml(trip.seat_layout)}</span>
        </div>
        <div style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 0.4rem;">
          ${escapeHtml(trip.from_city)} → ${escapeHtml(trip.via || 'Khuzdar')} → ${escapeHtml(trip.to_city)}
        </div>
        <div class="trip-timeline">
          <div class="time-box">
            <h4>${escapeHtml(trip.departure_time)}</h4>
            <div class="terminal-name">${escapeHtml(trip.from_terminal || trip.from_city)}</div>
          </div>
          <div class="trip-duration-indicator">
            <span style="font-size: 0.72rem; color: var(--text-muted); font-weight: 700;">via ${escapeHtml(trip.via || 'Khuzdar')}</span>
            <div class="trip-line"></div>
          </div>
          <div class="time-box">
            <h4>${escapeHtml(trip.arrival_time)}</h4>
            <div class="terminal-name">${escapeHtml(trip.to_terminal || trip.to_city)}</div>
          </div>
        </div>
      </div>

      <div class="trip-card-right">
        <span class="seats-avail-badge">💺 ${escapeHtml(availLabel)}</span>
        <div>
          <span class="price-sub">${escapeHtml(fareLabel)}</span>
          <div style="font-size: 1.4rem; font-weight: 800; color: var(--royal);">${formatPrice(trip.ticket_price)}</div>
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
  clearSeatTimer();
  navigateTo(`seats/${scheduleId}`);
};

// ============================================================================
// 3. Bus Seat Selection (Guest Friendly)
// ============================================================================
async function loadSeatSelection(scheduleId) {
  const gridContainer = document.getElementById('bus-grid-container');
  if (!gridContainer) return;

  gridContainer.innerHTML = '<div class="spinner"></div>';
  const selectedDate = document.getElementById('search-date')?.value || document.getElementById('rides-date')?.value || todayPkClient();

  try {
    const data = await apiCall(`/api/trips/${encodeURIComponent(scheduleId)}/seats?date=${encodeURIComponent(selectedDate)}`);
    state.seatMap = data;
    state.currentSchedule = { schedule_id: scheduleId, travel_date: selectedDate, ...data };
    updateSeatSummary();
    renderBusGrid(data);
  } catch {
    gridContainer.innerHTML = '<div class="empty-state">Unable to load seat map.</div>';
  }
}

function renderBusGrid(seatMap) {
  const container = document.getElementById('bus-grid-container');
  if (!container) return;

  const isSleeper = seatMap.bus_category === 'Sleeper';
  const is2x1 = seatMap.seat_layout === '2x1';
  const rowsMap = new Map();

  seatMap.seats.forEach((seat) => {
    if (!rowsMap.has(seat.row_no)) rowsMap.set(seat.row_no, []);
    rowsMap.get(seat.row_no).push(seat);
  });

  const sortedRows = Array.from(rowsMap.entries()).sort((a, b) => a[0] - b[0]);
  let html = '';

  sortedRows.forEach(([rowNum, rowSeats]) => {
    html += `<div class="bus-row"><span class="bus-row-num">R${rowNum}</span>`;
    if (isSleeper) {
      const leftColA = rowSeats.filter((s) => s.seat_id.includes('A'));
      const leftColB = is2x1 ? [] : rowSeats.filter((s) => s.seat_id.includes('B'));
      const rightCol = is2x1
        ? rowSeats.filter((s) => s.seat_id.includes('B') || s.seat_id.includes('C'))
        : rowSeats.filter((s) => s.seat_id.includes('C') || s.seat_id.includes('D'));

      html += renderSleeperPairHtml(leftColA);
      if (!is2x1 && leftColB.length) html += renderSleeperPairHtml(leftColB);
      html += `<div class="aisle-gap">aisle</div>`;
      html += renderSleeperPairHtml(rightCol);
    } else {
      const leftSeats = rowSeats.slice(0, 2);
      const rightSeats = rowSeats.slice(2);
      leftSeats.forEach((seat) => { html += renderSeatButtonHtml(seat); });
      html += `<div class="aisle-gap">aisle</div>`;
      rightSeats.forEach((seat) => { html += renderSeatButtonHtml(seat); });
    }
    html += `</div>`;
  });

  container.innerHTML = html;
}

function renderSeatButtonHtml(seat) {
  const isMine = state.selectedSeats.includes(seat.seat_id) || seat.seat_status === 'Mine';
  const isBooked = seat.seat_status === 'Booked';
  const isHeld = seat.seat_status === 'Held';
  let statusClass = 'seat-available';
  let disabledAttr = '';

  if (isMine) statusClass = 'seat-mine';
  else if (isBooked) { statusClass = 'seat-booked'; disabledAttr = 'disabled'; }
  else if (isHeld) { statusClass = 'seat-held'; disabledAttr = 'disabled'; }

  return `<button type="button" class="seat-btn ${statusClass}" ${disabledAttr} onclick="handleSeatClick('${escapeHtml(seat.seat_id)}')"><span>${escapeHtml(seat.seat_number)}</span></button>`;
}

function renderSleeperPairHtml(pair) {
  const lower = pair.find((s) => s.seat_id.endsWith('-L'));
  const upper = pair.find((s) => s.seat_id.endsWith('-U'));
  return `<div class="sleeper-pair">${upper ? renderSleeperButtonHtml(upper, 'Upper') : ''}${lower ? renderSleeperButtonHtml(lower, 'Lower') : ''}</div>`;
}

function renderSleeperButtonHtml(seat, berth) {
  const isMine = state.selectedSeats.includes(seat.seat_id) || seat.seat_status === 'Mine';
  const isBooked = seat.seat_status === 'Booked';
  const isHeld = seat.seat_status === 'Held';
  let statusClass = 'seat-available';
  let disabledAttr = '';

  if (isMine) statusClass = 'seat-mine';
  else if (isBooked) { statusClass = 'seat-booked'; disabledAttr = 'disabled'; }
  else if (isHeld) { statusClass = 'seat-held'; disabledAttr = 'disabled'; }

  return `<button type="button" class="seat-btn sleeper-btn ${statusClass}" ${disabledAttr} onclick="handleSeatClick('${escapeHtml(seat.seat_id)}')"><span class="berth-label">${berth[0]}</span><span>${escapeHtml(seat.seat_number)}</span></button>`;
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
  const unitPrice = sched ? (sched.ticket_price || 0) : 0;
  const total = unitPrice * count;

  if (sched) {
    document.getElementById('summary-operator').textContent = `${sched.operator || '-'} (${sched.bus_type || sched.bus_category || ''})`;
    document.getElementById('summary-route').textContent = `${sched.from_city || 'Quetta'} → ${sched.via || 'Khuzdar'} → ${sched.to_city || 'Karachi'}`;
    document.getElementById('summary-time').textContent = sched.departure_time || '07:30 AM';
    document.getElementById('summary-date').textContent = formatDate(sched.travel_date);
  }

  document.getElementById('summary-seat-count').textContent = `${count} / 6`;
  document.getElementById('summary-fare').textContent = formatPrice(unitPrice);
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

  const total = (sched.ticket_price || 0) * seats.length;
  document.getElementById('checkout-operator').textContent = `${sched.operator} (${sched.bus_type || sched.bus_category})`;
  document.getElementById('checkout-route').textContent = `${sched.from_city} → ${sched.via || 'Khuzdar'} → ${sched.to_city}`;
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
    const hasAuth = Boolean(state.token || state.otpAccessTokens[bookingId]);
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

async function loadCars() {
  const container = document.getElementById('cars-grid-container');
  if (!container) return;
  container.innerHTML = '<div class="spinner"></div>';

  const route = document.getElementById('car-route-filter')?.value || 'Quetta - Khuzdar';
  const date = document.getElementById('car-start-date')?.value || todayPkClient();

  try {
    const cars = await apiCall('/api/cars', 'GET', null, false, true);
    if (!cars || !cars.length) {
      container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><h3>No 2D Cars Available</h3></div>';
      return;
    }

    const cards = await Promise.all(cars.map(async (car) => {
      let bookedSeats = [];
      try {
        const seatRes = await apiCall(`/api/cars/booked-seats?carId=${encodeURIComponent(car.car_id)}&route=${encodeURIComponent(route)}&date=${encodeURIComponent(date)}`, 'GET', null, false, true);
        bookedSeats = seatRes.bookedSeats || [];
      } catch {}
      return renderCarCardHtml(car, route, bookedSeats);
    }));

    container.innerHTML = cards.join('');
  } catch {
    container.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Unable to load cars.</div>';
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
        <img class="car-image" src="${escapeHtml(car.image_2d_url)}" alt="${escapeHtml(car.model)}" onerror="this.src='/assets/images/corolla-gli.jpg'">
      </div>
      <div class="car-card-body">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem; margin-bottom:0.4rem;">
          <div>
            <h3 style="font-size:1.15rem;">${escapeHtml(car.model)}</h3>
            <span style="font-size:0.82rem; color:var(--text-muted);">${escapeHtml(car.type)}</span>
          </div>
          <span class="badge ${availCount > 0 ? 'badge-confirmed' : 'badge-cancelled'}">${escapeHtml(seatsText)}</span>
        </div>

        <div class="car-features-list">
          ${(car.features || []).slice(0, 4).map((f) => `<span class="car-feature-pill">${escapeHtml(f)}</span>`).join('')}
        </div>

        <div style="font-size:0.84rem; background:var(--surface-alt); border:1px solid var(--border); border-radius:8px; padding:0.65rem 0.85rem; margin-bottom:0.9rem;">
          <div style="display:flex; justify-content:space-between;"><span>${escapeHtml(t('car.frontSeat'))}:</span><strong>${formatPrice(fares.front)}</strong></div>
          <div style="display:flex; justify-content:space-between;"><span>${escapeHtml(t('car.backSeat'))}:</span><strong>${formatPrice(fares.back)}</strong></div>
          <div style="display:flex; justify-content:space-between; color:var(--royal);"><span>${escapeHtml(t('car.completeCar'))}:</span><strong>${formatPrice(fares.complete)}</strong></div>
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
    const cars = await apiCall('/api/cars', 'GET', null, false, true);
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
  if (!state.token && !otpToken) {
    showToast(state.lang === 'ur' ? 'پہلے لاگ ان یا فون OTP سے تصدیق کریں' : 'Please sign in or verify via Phone OTP first.', 'error');
    return;
  }

  const headers = {};
  if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
  if (otpToken) headers['X-Ticket-Access-Token'] = otpToken;

  try {
    const res = await fetch(`${API}/api/tickets/${encodeURIComponent(id)}/download`, { headers });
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
  container.innerHTML = '<div class="spinner"></div>';

  try {
    const bookings = await apiCall('/api/bookings/mine', 'GET', null, true);
    if (!bookings || !bookings.length) {
      container.innerHTML = `<div class="empty-state"><div class="empty-icon">🎟️</div><h3>${state.lang === 'ur' ? 'کوئی بکنگ موجود نہیں' : 'No Bookings Yet'}</h3><button type="button" onclick="navigateTo('rides')" class="btn btn-primary" style="margin-top:0.85rem;">${escapeHtml(t('hero.ctaBus'))}</button></div>`;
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
  } catch {}
};

// ============================================================================
// 8. Auth & Contact Form Handlers
// ============================================================================
async function handleLoginSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  try {
    const res = await apiCall('/api/auth/login', 'POST', { email, password });
    state.token = res.token;
    state.user = res.user;
    localStorage.setItem('et_token', res.token);
    localStorage.setItem('et_user', JSON.stringify(res.user));
    updateAuthUI();
    closeAuthModal();
    showToast(state.lang === 'ur' ? `خوش آمدید، ${res.user.name}!` : `Welcome back, ${res.user.name}!`, 'success');
    if (window.location.hash === '#my-bookings') loadMyBookings();
  } catch {}
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;
  const phone = document.getElementById('reg-phone').value.trim();
  const cnic = document.getElementById('reg-cnic').value.trim();
  const currentAddress = document.getElementById('reg-address').value.trim();

  if (!/^[0-9]{5}-[0-9]{7}-[0-9]$/.test(cnic)) {
    showToast(state.lang === 'ur' ? 'شناختی کارڈ نمبر 12345-1234567-1 فارمیٹ میں لکھیں' : 'Invalid CNIC format (12345-1234567-1)', 'error');
    return;
  }

  try {
    const res = await apiCall('/api/auth/register', 'POST', { name, email, password, phone, cnic, currentAddress });
    state.token = res.token;
    state.user = res.user;
    localStorage.setItem('et_token', res.token);
    localStorage.setItem('et_user', JSON.stringify(res.user));
    updateAuthUI();
    closeAuthModal();
    showToast(state.lang === 'ur' ? `اکاؤنٹ بن گیا! خوش آمدید ${res.user.name}` : `Account created! Welcome, ${res.user.name}.`, 'success');
  } catch {}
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
  applyLanguage(state.lang);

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
  attachCNICMask(document.getElementById('car-pass-cnic'));

  // Search & Navigation listeners
  document.getElementById('bus-search-form')?.addEventListener('submit', handleSearchFormSubmit);
  document.getElementById('btn-clear-save-data')?.addEventListener('click', handleClearSaveData);
  document.getElementById('btn-modify-search')?.addEventListener('click', () => navigateTo('home'));
  document.getElementById('btn-filter-rides')?.addEventListener('click', loadUpcomingRides);
  document.getElementById('btn-back-to-search')?.addEventListener('click', () => navigateTo('rides'));
  document.getElementById('btn-proceed-passengers')?.addEventListener('click', () => navigateTo('payment'));
  document.getElementById('btn-back-to-seats')?.addEventListener('click', () => {
    if (state.currentSchedule) navigateTo(`seats/${state.currentSchedule.schedule_id}`);
    else navigateTo('rides');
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
    if (state.token) navigateTo('my-bookings');
    else openAuthModal('login');
  });
  document.getElementById('find-booking-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    requestPhoneOtpFlow();
  });
  document.getElementById('btn-check-ref-only')?.addEventListener('click', handleCheckRefOnly);
  document.getElementById('btn-resend-otp')?.addEventListener('click', requestPhoneOtpFlow);
  document.getElementById('otp-verify-form')?.addEventListener('submit', handleVerifyOtpSubmit);

  // Auth modal listeners
  document.getElementById('btn-open-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('btn-logout')?.addEventListener('click', handleLogout);
  document.getElementById('btn-close-auth-modal')?.addEventListener('click', closeAuthModal);
  document.getElementById('tab-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('tab-register')?.addEventListener('click', () => openAuthModal('register'));
  document.getElementById('login-form')?.addEventListener('submit', handleLoginSubmit);
  document.getElementById('register-form')?.addEventListener('submit', handleRegisterSubmit);
  document.getElementById('contact-form')?.addEventListener('submit', handleContactSubmit);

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

  handleRoute();
});
