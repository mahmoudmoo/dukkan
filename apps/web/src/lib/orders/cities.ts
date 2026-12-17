/**
 * Cities the shop delivers to, for the checkout's city select. The API stores the English name
 * (one spelling for every order, whatever language the shopper used); the select shows the
 * shopper's language.
 */
export const DELIVERY_CITIES = [
  { en: 'Cairo', ar: 'القاهرة' },
  { en: 'Giza', ar: 'الجيزة' },
  { en: 'Alexandria', ar: 'الإسكندرية' },
  { en: '6th of October', ar: '6 أكتوبر' },
  { en: 'New Cairo', ar: 'القاهرة الجديدة' },
  { en: 'Shubra El Kheima', ar: 'شبرا الخيمة' },
  { en: 'Port Said', ar: 'بورسعيد' },
  { en: 'Suez', ar: 'السويس' },
  { en: 'Ismailia', ar: 'الإسماعيلية' },
  { en: 'Mansoura', ar: 'المنصورة' },
  { en: 'Tanta', ar: 'طنطا' },
  { en: 'Zagazig', ar: 'الزقازيق' },
  { en: 'Damietta', ar: 'دمياط' },
  { en: 'Banha', ar: 'بنها' },
  { en: 'Shibin El Kom', ar: 'شبين الكوم' },
  { en: 'Damanhur', ar: 'دمنهور' },
  { en: 'Kafr El Sheikh', ar: 'كفر الشيخ' },
  { en: 'Fayoum', ar: 'الفيوم' },
  { en: 'Beni Suef', ar: 'بني سويف' },
  { en: 'Minya', ar: 'المنيا' },
  { en: 'Asyut', ar: 'أسيوط' },
  { en: 'Sohag', ar: 'سوهاج' },
  { en: 'Qena', ar: 'قنا' },
  { en: 'Luxor', ar: 'الأقصر' },
  { en: 'Aswan', ar: 'أسوان' },
  { en: 'Hurghada', ar: 'الغردقة' },
  { en: 'Sharm El Sheikh', ar: 'شرم الشيخ' },
  { en: 'Marsa Matrouh', ar: 'مرسى مطروح' },
] as const;
