export const ROUTES = {
  HOME: "/",
  MENU: "/menu",
  // Merged menu + online ordering page (dev); legacy /dat-mon and
  // /thuc-don redirect here (see App.tsx).
  ONLINE_ORDER: "/menu",
  RESERVE: "/booking",
  BOOKING: "/booking",
  BOOKING_SUCCESS: "/booking/success",
  PROFILE: "/profile",
  RESERVATIONS: "/reservations",
  ABOUT: "/about",
  FEEDBACK_WEBSITE: "/feedback/website",
  FEEDBACK_FOOD: "/feedback/food",
  CONTACT: "/#location",
  PRIVACY: "/privacy",
  TERMS: "/terms",
  PRIVACY_TERMS: "/privacy-terms",
  CAREERS: "/careers",
  MENU_ITEMS: {
    TOM_YUM: "/menu?q=Tom%20Yum",
    PAD_THAI: "/menu?q=Pad%20Thai",
    SOM_TAM: "/menu?q=Sontam",
    DESSERTS: "/menu?q=Mango%20Sticky%20Rice",
  },
  AUTH: {
    LOGIN: "/login",
    REGISTER: "/register",
    FORGOT_PASSWORD: "/forgot-password",
    RESET_PASSWORD: "/reset-password",
  },
} as const;

export const THAI_DISHES = [
  { name: "Tom Yum", translationKey: "specialtyTomYumName", href: ROUTES.MENU_ITEMS.TOM_YUM },
  { name: "Pad Thai", translationKey: "specialtyPadThaiName", href: ROUTES.MENU_ITEMS.PAD_THAI },
  { name: "Sontam", translationKey: "specialtySomTamName", href: ROUTES.MENU_ITEMS.SOM_TAM },
  { name: "Mango Sticky Rice", translationKey: "specialtyMangoStickyRiceName", href: ROUTES.MENU_ITEMS.DESSERTS },
] as const;

export const INFORMATION_RESTAURANT = {
  address: "K38/37 Nguyễn Duy Hiệu, lối vào chính 49 Nguyễn Văn Thoại",
  phone: "0905 473 728",
  email: "mixfood1708@gmail.com",
  openHours: "09:00 - 21:50",
} as const;

export const TIME_SLOTS = [
  "9:00",
  "9:30",
  "10:00",
  "10:30",
  "11:00",
  "11:30",
  "12:00",
  "12:30",
  "13:00",
  "13:30",
  "14:00",
  "14:30",
  "15:00",
  "15:30",
  "16:00",
  "16:30",
  "17:00",
  "17:30",
  "18:00",
  "18:30",
] as const;

export const SOCIAL_LINKS = [
  {
    name: "Facebook",
    url: "https://www.facebook.com/mixfoodamthucthai",
    color: "hover:text-blue-600",
  },
  {
    name: "Instagram",
    url: "https://www.instagram.com/mixfooddanang",
    color: "hover:text-pink-600",
  },
  {
    name: "Twitter",
    url: "https://twitter.com/mixfooddanang",
    color: "hover:text-sky-600",
  },
] as const;

export const GUEST_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, "> 8"] as const;
