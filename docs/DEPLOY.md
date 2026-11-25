# تنصيب النظام على سيرفر محلي (Mini PC)

كل شيء على جهاز واحد: قاعدة البيانات (PostgreSQL 17)، والتطبيق، والنسخ الاحتياطي اليومي. لا يحتاج إنترنت ليعمل داخل الشبكة.

## 1. الجهاز
- **النظام:** Ubuntu Server 24.04 LTS، بدون واجهة رسومية. فعّل OpenSSH أثناء التنصيب.
- **المواصفات:** 8GB رام كحد أدنى (16GB أفضل)، SSD بسعة 256GB أو أكثر، شبكة سلكية.
- **الـBIOS:** فعّل «Restore on AC Power Loss → Power On» عشان يرجع يشتغل لحاله بعد انقطاع الكهرباء، وركّب UPS.
- **الراوتر:** ثبّت للجهاز IP ثابت (DHCP reservation)، مثلاً `192.168.1.50`.

## 2. التنصيب (مرة واحدة)
```bash
sudo apt update && sudo apt full-upgrade -y && sudo apt install -y git unattended-upgrades
git clone -b local-server https://github.com/mba-x86/Civil-Defense-vehicle-management-system.git /opt/cdvms
cd /opt/cdvms
sudo ./deploy/install.sh
```
السكربت بيثبّت Docker، وبيطلب بريد وكلمة مرور مدير النظام، وبيولّد كل كلمات السر في `.env` (صلاحيات 600)، وبيشغّل النظام.
بعدها افتح من أي جهاز على نفس الشبكة: `http://192.168.1.50/`

الخدمات بتشتغل لحالها مع تشغيل الجهاز (`restart: unless-stopped` + خدمة Docker مفعّلة).

## 3. نقل البيانات من Supabase (مرة واحدة)
من لوحة Supabase: **Connect → Session pooler** وانسخ رابط الاتصال، وكلمة سر القاعدة من **Project Settings → Database**.
```bash
cd /opt/cdvms
sudo SUPABASE_DB_URL='postgresql://postgres.gwbffifywvrtprhxxbqh:<كلمة السر>@<host>:5432/postgres' ./deploy/import-supabase.sh
```
بيستبدل البيانات المحلية بكل بيانات السحابة (المركبات، الكتب، الصيانة، الورشات، الحسابات). كلمات مرور المستخدمين بتضل نفسها.

## 4. التشغيل اليومي
| المهمة | الأمر (من `/opt/cdvms`) |
|---|---|
| الحالة | `sudo docker compose ps` |
| السجلات | `sudo docker compose logs -f app` |
| إعادة التشغيل | `sudo docker compose restart app` |
| التحديث لنسخة جديدة | `sudo git pull && sudo docker compose up -d --build` |
| نسخة احتياطية الآن | `sudo docker compose exec backup bash /backup.sh now` |
| الاسترجاع من نسخة | `sudo ./deploy/restore.sh backups/<المجلد>` |

## 5. النسخ الاحتياطي
- كل يوم الساعة 2:00 فجراً: نسخة من القاعدة (`cdvms.dump`) وأرشيف لملفات الكتب (`files.tar.gz`) في `/opt/cdvms/backups/<التاريخ>`. بتنحذف النسخ الأقدم من 30 يوم.
- **انسخ مجلد `backups` لجهاز ثاني أو هارد خارجي بشكل دوري.** نسخة على نفس الجهاز ما بتحمي من تلف الهارد. مثال لهارد USB موصول:
  ```bash
  sudo rsync -a /opt/cdvms/backups/ /mnt/usb/cdvms-backups/
  ```
- احفظ نسخة من ملف `.env` بمكان آمن: بدونه ما بتقدر تسترجع على جهاز جديد بنفس كلمات السر.

## 6. الوصول من خارج الشبكة (اختياري)
- **Tailscale** (الأسهل والأأمن): `curl -fsSL https://tailscale.com/install.sh | sh && sudo tailscale up`، وركّبه على أجهزة المستخدمين.
- **Cloudflare Tunnel** إذا بدك رابط HTTPS عام بدون فتح بورتات. بعدها حط `COOKIE_SECURE=true` في `.env` إذا كل المستخدمين بيدخلوا عبر HTTPS فقط، ثم `sudo docker compose up -d`.
- لا تفتح بورت 80 على الراوتر مباشرة.

## 7. الأمان
- القاعدة غير مكشوفة على الشبكة؛ التطبيق بيتصل بمستخدم محدود الصلاحيات (`cdvms_app`) وكل الصلاحيات مفروضة بالـRLS داخل القاعدة.
- التحديثات الأمنية للنظام بتنزل تلقائياً (`unattended-upgrades`).
- جدار ناري:
  ```bash
  sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw enable
  ```
  ملاحظة: Docker بيفتح البورت المنشور بغض النظر عن ufw؛ هذا مقبول هون لأن المنشور بس بورت التطبيق.
