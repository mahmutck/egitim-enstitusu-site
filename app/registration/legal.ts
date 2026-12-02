/**
 * Legal texts shown on the registration form, /katilim-sozlesmesi and /kvkk-aydinlatma.
 * Drafted from the institute's paper "Kayıt, Gizlilik, KVKK ve Anlayış Beyan Formu" and
 * reorganised so that optional consents (photo/video publication, announcements) are separate
 * from the contract. Must be reviewed by a lawyer; bump TERMS_VERSION in shared.ts on any change.
 */

import { NEWSLETTER_ENABLED } from "../newsletter/shared.ts";

export const COMPANY = {
  name: "Uluslararası Akreditasyon ve Psikolojik Araştırmalar Enstitüsü Eğitim Danışmanlık Ltd. Şti.",
  short: "Eğitim Enstitüsü",
  taxNo: "8900483864",
  address: "Nurtepe Mahallesi Çeşme Sokak No:30/1 Ekşioğlu Sadabat Park Evleri C Blok 18, Kağıthane / İstanbul",
  email: "info@eenstitu.com",
  phone: "+90 505 505 34 20",
};

export type LegalSection = { title: string; paragraphs: string[] };

/** Participation agreement: the contract the registrant must accept. */
export const AGREEMENT: LegalSection[] = [
  {
    title: "1. Taraflar ve kapsam",
    paragraphs: [
      `Bu sözleşme, ${COMPANY.name} (“Eğitim Enstitüsü”) ile kayıt formunu dolduran katılımcı arasındadır. Yüz yüze veya çevrim içi yapılan seminer, kurs, atölye, uygulamalı çalışma, seans ve koçluk faaliyetlerinin tamamı bu sözleşmede “Eğitim” olarak anılır.`,
    ],
  },
  {
    title: "2. Fikri mülkiyet",
    paragraphs: [
      "Eğitimde kullanılan ses ve görüntü kayıtları, yazılı belgeler, slayt ve sunumlar ile diğer tüm içerikler 6098 sayılı Türk Borçlar Kanunu ve 5846 sayılı Fikir ve Sanat Eserleri Kanunu kapsamında eğitmene ve Eğitim Enstitüsü’ne aittir.",
      "Katılımcı bu içerikleri izinsiz kaydedemez, kopyalayamaz, değiştiremez, kiralayamaz, ödünç veremez, satamaz, iletemez, yayımlayamaz ve başka kurum veya kişilerin belgelerinde kullanamaz. Bu maddenin ihlali hâlinde yasal yollara başvurulabilir.",
    ],
  },
  {
    title: "3. Gizlilik",
    paragraphs: [
      "Katılımcı; eğitimde edindiği bilgi ve belgeleri, diğer katılımcılar, danışanlar ve eğitmenlerle ilgili bilgileri ve Eğitim Enstitüsü’nün iş birliği yaptığı kurumlara ait bilgileri kimseyle paylaşmayacağını kabul eder.",
      "Katılımcı, eğitim sırasında kendisinin çektiği ses, video ve fotoğrafları Eğitim Enstitüsü’nün ve eğitmenin yazılı izni olmadan hiçbir ortamda paylaşmayacağını kabul eder.",
    ],
  },
  {
    title: "4. Eğitimin niteliği: tedavi değildir",
    paragraphs: [
      "Eğitimlerde teşhis konulmaz, tedavi sözü verilmez, ilaç önerilmez. Eğitim; bir hekimin, psikiyatristin, psikoloğun veya herhangi bir tıbbi tedavinin yerine geçmez. Grup veya bire bir seanslar koçluk hizmeti niteliğindedir.",
      "Katılımcı, yasal olarak sahip olduğu bir yetki yoksa, bu eğitim ve sertifikayla teşhis, tedavi veya terapi yapmaya yetkili olmayacağını bilir. Türkiye dışındaki ülkelerde katıldığı çalışmaların hipnoz koçluğu niteliğinde olduğunu kabul eder.",
      "Katılımcı, eğitim sonrasında kendi yürüteceği çalışmalardan doğabilecek sonuçlardan Eğitim Enstitüsü’nü, Hipnoter Akademie’yi, ilgili sertifika kurumlarını ve eğitmenleri sorumlu tutmayacağını kabul eder.",
    ],
  },
  {
    title: "5. Katılım ve sağlık beyanı",
    paragraphs: [
      "Katılımcı 18 yaşını doldurduğunu, eğitim içeriği hakkında bilgilendirildiğini ve eğitime katılmasına engel bir sağlık durumu bulunmadığını beyan eder. Eğitim sırasında yoğun bir duygusal veya bedensel tepki yaşarsa bunu eğitmene bildirir ve çalışmaya ara verebilir.",
      "Katılımcı, Eğitim Enstitüsü’ne verdiği bilgilerin doğru olduğunu beyan eder.",
    ],
  },
  {
    title: "6. Davranış kuralları",
    paragraphs: [
      "Katılımcı eğitim ortamında hakaret, aşağılama ve kırıcı eleştiriden uzak durur, etik kurallara uyar. Bu kurallara uymayan katılımcı eğitimden çıkarılabilir; bu durumda ücret iadesi yapılmaz.",
      "Eğitim Enstitüsü’nden aldığı eğitimlerin ardından aynı alanda eğitim vermeye başlayan katılımcının ileri düzey eğitimlere kabulü Eğitim Enstitüsü’nün takdirindedir.",
    ],
  },
  {
    title: "7. Ödeme, iptal ve iade",
    paragraphs: [
      "Kayıt, eğitim ücretinin ödenmesiyle kesinleşir. Ücretin ödenmesine rağmen eğitime katılmayan katılımcıya ücret iadesi yapılmaz. Eğitim Enstitüsü’nün eğitimi iptal etmesi veya ertelemesi hâlinde ödenen ücret iade edilir ya da katılımcının tercihine göre bir sonraki döneme aktarılır.",
    ],
  },
  {
    title: "8. Kişisel veriler",
    paragraphs: [
      "Kişisel verilerin işlenmesine ilişkin bilgiler ayrıca sunulan Aydınlatma Metni’nde yer alır. Fotoğraf ve video kayıtlarının yayımlanması ile duyuru iletileri katılımcının isteğe bağlı onayına tabidir; bu onaylar verilmese de eğitime katılım engellenmez.",
    ],
  },
];

/** KVKK Article 10 privacy notice for registrations. */
const ALL_PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: "Veri sorumlusu",
    paragraphs: [`${COMPANY.name}, Vergi no: ${COMPANY.taxNo}, ${COMPANY.address}. E-posta: ${COMPANY.email}`],
  },
  {
    title: "Hangi verileri işliyoruz?",
    paragraphs: [
      "Kimlik ve iletişim: ad soyad, doğum yılı, e-posta adresi, cep telefonu numarası; isteğe bağlı olarak meslek, şehir ve Instagram kullanıcı adı.",
      "Eğitim ve ödeme: kayıt olduğunuz eğitim, kayıt kodu, ödeme yöntemi ve ödeme durumu, sertifika bilgileri.",
      "Onay kayıtları: sözleşmeyi ve bu metni hangi sürümüyle, hangi tarihte onayladığınız; isteğe bağlı onaylarınız.",
      "İsteğe bağlı onay vermeniz hâlinde: eğitim sırasında çekilen fotoğraf ve video kayıtlarınız.",
      "Sağlık durumunuza ilişkin ayrıntılı bilgi toplamıyoruz; yalnızca eğitime katılmanıza engel bir durum bulunmadığını beyan etmenizi istiyoruz.",
    ],
  },
  {
    title: "Hangi amaçla ve hangi hukuki sebeple?",
    paragraphs: [
      "Kaydınızı almak, eğitimi düzenlemek, ödemeyi takip etmek, sizinle eğitim hakkında iletişim kurmak ve sertifikanızı düzenlemek: sözleşmenin kurulması ve ifası (KVKK m. 5/2-c).",
      "Faturalandırma ve yasal kayıtların tutulması: kanuni yükümlülük (KVKK m. 5/2-ç).",
      "Eğitim bittikten sonra deneyiminizi sormak için bir değerlendirme daveti ve bir hatırlatma e-postası göndermek, sertifika doğrulama sayfasında adınızı yayımlamak: meşru menfaat (KVKK m. 5/2-f). Bu iletileri almak istemezseniz bize yazmanız yeterlidir.",
      "Fotoğraf ve videolarınızın tanıtım amacıyla yayımlanması ile yeni eğitim ve etkinlik duyurularının gönderilmesi: yalnızca açık rızanız (KVKK m. 5/1). Bu onayları vermek zorunlu değildir ve dilediğiniz zaman geri alabilirsiniz; geri alma, o tarihe kadar yapılan işlemleri etkilemez.",
    ],
  },
  {
    title: "E-posta duyuru aboneliği",
    paragraphs: [
      "Sitemizden veya kayıt formundan duyurularımıza abone olursanız e-posta adresiniz, ilgilendiğiniz eğitimler, abonelik onay tarihiniz, aboneliği nereden başlattığınız ve hangi duyuruların size gönderildiği işlenir.",
      "Hukuki sebep açık rızanızdır (KVKK m. 5/1). Bu onay, 6563 sayılı Elektronik Ticaretin Düzenlenmesi Hakkında Kanun kapsamında ticari elektronik ileti onayı olarak da kaydedilir; mevzuatın gerektirdiği hâllerde İleti Yönetim Sistemi’ne (İYS) bildirilir.",
      "Sitemizden başlatılan abonelikler, e-postanıza gönderilen bağlantıyı onaylamanızla başlar; onaylamazsanız size duyuru gönderilmez. Kayıt formunda duyuru iznini işaretlemeniz hâlinde, kayıt olduğunuz e-posta adresi ayrıca onay gerekmeden listeye eklenir.",
      "Duyurular yalnızca e-postayla gönderilir. Kayıt formunda SMS ve WhatsApp için de izin verdiyseniz, bu kanallardan duyuru ancak İYS kaydı tamamlandıktan sonra gönderilir.",
      "Her duyuru e-postasındaki bağlantıyla tek tıkla abonelikten çıkabilir veya ilgi alanlarınızı değiştirebilirsiniz; ayrılma talebiniz hemen uygulanır ve size bir daha duyuru gönderilmez. Talebinizi info@eenstitu.com adresine yazarak da iletebilirsiniz.",
    ],
  },
  {
    title: "Kimlerle paylaşıyoruz?",
    paragraphs: [
      "Eğitimi veren eğitmenle; e-posta gönderimi, web barındırma ve muhasebe gibi hizmetleri aldığımız tedarikçilerle (hizmetin gerektirdiği ölçüde); yasal zorunluluk hâlinde yetkili kamu kurumlarıyla.",
      "Fotoğraf ve video kayıtları, yalnızca açık rıza vermeniz hâlinde eğitmen Ahmet Demir ve iş birliği yaptığımız Hipnoter Akademie ile paylaşılır ve web sitesi, sosyal medya ve basılı tanıtımlarda kullanılır.",
      "E-posta ve barındırma hizmeti sağlayıcılarımızın sunucuları yurt dışında bulunabilir; bu aktarımlar KVKK m. 9’a uygun şekilde yapılır. Verileriniz satılmaz ve pazarlama amacıyla üçüncü kişilere verilmez.",
    ],
  },
  {
    title: "Ne kadar süre saklıyoruz?",
    paragraphs: [
      "Kayıt, ödeme ve sertifika bilgileri ilgili mevzuatın öngördüğü süre boyunca (vergi ve ticari kayıtlar için 10 yıl) saklanır; ödeme yapılmayan veya iptal edilen kayıtlar 1 yıl sonra otomatik olarak silinir.",
      "Onaylanmayan abonelik talepleri 30 gün sonra silinir. Abonelikten çıktığınızda size bir daha ileti gönderilmez; onayınıza ve ayrılma tarihinize ilişkin kayıt, mevzuat gereği ve ayrılma talebinize uyduğumuzu gösterebilmek için 3 yıl saklanır, ardından silinir.",
      "Diğer rızaya dayalı veriler, rızanızı geri aldığınızda silinir veya anonim hâle getirilir. Silinmesini istediğiniz veriler için dilediğiniz zaman başvurabilirsiniz.",
    ],
  },
  {
    title: "Haklarınız",
    paragraphs: [
      "KVKK m. 11 uyarınca verilerinizin işlenip işlenmediğini öğrenme, bilgi isteme, işleme amacını ve kimlere aktarıldığını öğrenme, eksik veya yanlış işlenmişse düzeltilmesini, silinmesini isteme, itiraz etme ve zarara uğramanız hâlinde tazminat talep etme haklarına sahipsiniz.",
      `Başvurularınızı ${COMPANY.email} adresine veya ${COMPANY.address} adresine yazılı olarak iletebilirsiniz. Başvurunuz en geç 30 gün içinde yanıtlanır.`,
    ],
  },
];

/** The newsletter section is shown once the newsletter is live. */
export const PRIVACY_NOTICE = ALL_PRIVACY_SECTIONS.filter((section) => NEWSLETTER_ENABLED || section.title !== "E-posta duyuru aboneliği");

/** Optional consents, each its own checkbox on the form. */
export const MEDIA_CONSENT_TEXT = "Eğitim sırasında çekilen fotoğraf ve videolarımın Eğitim Enstitüsü, eğitmen Ahmet Demir ve Hipnoter Akademie tarafından web sitesi, sosyal medya ve tanıtımlarda kullanılmasına ve bu amaçla paylaşılmasına açık rıza veriyorum. Bu izni dilediğim zaman geri alabileceğimi biliyorum.";
export const MARKETING_CONSENT_TEXT = "Yeni eğitim ve etkinlik duyurularının bana e-posta, SMS ve WhatsApp ile gönderilmesini istiyorum.";
