import { useState, useEffect, useCallback } from 'react';
import { motion } from 'motion/react';
import { Compass, MapPin, AlertCircle, Navigation, Share2, Globe, RefreshCw } from 'lucide-react';
import { MAJOR_CITIES } from '../constants';
import { safeLocalStorageGet, safeLocalStorageSet } from '../lib/utils';

export const QiblaSection = () => {
  const [coords, setCoords] = useState<{ lat: number; lng: number; name?: string } | null>(() => {
    try {
      const saved = safeLocalStorageGet('qibla_coords');
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });
  const [qiblaAngle, setQiblaAngle] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [showCitySelector, setShowCitySelector] = useState(false);
  const [heading, setHeading] = useState<number>(0);

  const KAABA_COORDS = { lat: 21.4225, lng: 39.8262 };

  const calculateQibla = useCallback((lat: number, lng: number) => {
    const φ1 = lat * Math.PI / 180;
    const λ1 = lng * Math.PI / 180;
    const φ2 = KAABA_COORDS.lat * Math.PI / 180;
    const λ2 = KAABA_COORDS.lng * Math.PI / 180;

    const y = Math.sin(λ2 - λ1);
    const x = Math.cos(φ1) * Math.tan(φ2) - Math.sin(φ1) * Math.cos(λ2 - λ1);
    let qibla = Math.atan2(y, x) * 180 / Math.PI;
    qibla = (qibla + 360) % 360;
    setQiblaAngle(qibla);
  }, []);

  const selectCity = (city: { name: string; lat: number; lon: number }) => {
    const next = { lat: city.lat, lng: city.lon, name: city.name };
    setCoords(next);
    safeLocalStorageSet('qibla_coords', JSON.stringify(next));
    calculateQibla(city.lat, city.lon);
    setError(null);
    setIsLocating(false);
    setShowCitySelector(false);
  };

  const detectLocation = useCallback(() => {
    setError(null);
    setIsLocating(true);
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          const next = { lat: latitude, lng: longitude, name: 'موقعي الحالي' };
          setCoords(next);
          safeLocalStorageSet('qibla_coords', JSON.stringify(next));
          calculateQibla(latitude, longitude);
          setIsLocating(false);
          setShowCitySelector(false);
          window.dispatchEvent(new CustomEvent('log_spiritual_event', {
            detail: {
              content: 'حددت اتجاه القبلة من موقعي الحالي',
              icon: '🧭',
              type: 'qibla'
            }
          }));
        },
        () => {
          setIsLocating(false);
          setError('تعذر الوصول للموقع التلقائي. يمكنك اختيار مدينتك مباشرة أدناه:');
          setShowCitySelector(true);
        },
        { timeout: 6000 }
      );
    } else {
      setIsLocating(false);
      setError('المتصفح لا يدعم تحديد الموقع تلقائياً. اختر مدينتك أدناه:');
      setShowCitySelector(true);
    }
  }, [calculateQibla]);

  useEffect(() => {
    if (coords) {
      calculateQibla(coords.lat, coords.lng);
    } else {
      detectLocation();
    }

    let lastHeadingUpdate = 0;
    const handleOrientation = (e: DeviceOrientationEvent) => {
      const now = Date.now();
      if (now - lastHeadingUpdate < 60) return;
      lastHeadingUpdate = now;
      const webkitCompassHeading = (e as any).webkitCompassHeading;
      if (webkitCompassHeading !== undefined && webkitCompassHeading !== null) {
        setHeading(webkitCompassHeading);
      } else if (e.alpha !== null && e.alpha !== undefined) {
        setHeading(360 - e.alpha);
      }
    };

    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, []);

  return (
    <div className="space-y-5 max-w-2xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white/95 dark:bg-[#171412]/95 p-5 sm:p-6 rounded-2xl border border-amber-200/50 dark:border-amber-900/40 shadow-sm">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-amber-950 dark:text-amber-50 font-kufi">اتجاه القبلة</h2>
          <p className="text-xs sm:text-sm text-amber-800/70 dark:text-amber-300/70 mt-1">
            {coords?.name ? `الموقع النشط: ${coords.name}` : 'تحديد اتجاه القبلة بناءً على موقعك أو مدينتك'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => setShowCitySelector(!showCitySelector)}
            className={`h-9 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${showCitySelector ? 'bg-amber-700 text-white border-amber-700' : 'bg-amber-50 dark:bg-amber-900/30 border-amber-200/60 dark:border-amber-800/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100'}`}
          >
            <Globe size={15} />
            <span>المدينة</span>
          </button>
          <button
            onClick={detectLocation}
            disabled={isLocating}
            className="w-9 h-9 flex items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200/60 dark:border-amber-800/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors disabled:opacity-50"
            title="إعادة تحديد الموقع التلقائي"
          >
            <RefreshCw size={16} className={isLocating ? 'animate-spin' : ''} />
          </button>
          {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && coords && qiblaAngle !== null && (
            <button
              onClick={() => {
                navigator.share({
                  title: 'اتجاه القبلة',
                  text: `موقعي (${coords.name || 'الحالي'}): ${coords.lat.toFixed(4)}° N, ${coords.lng.toFixed(4)}° E\nزاوية القبلة: ${qiblaAngle.toFixed(1)}° من الشمال`
                }).catch(console.error);
              }}
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-900/30 border border-amber-200/60 dark:border-amber-800/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors shrink-0"
              title="مشاركة اتجاه القبلة"
            >
              <Share2 size={16} />
            </button>
          )}
        </div>
      </div>

      {showCitySelector && (
        <div className="bg-white/95 dark:bg-[#171412]/95 p-4 rounded-2xl border border-amber-200/60 dark:border-amber-900/40 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 dark:text-amber-200">اختر مدينة لحساب زاوية القبلة:</span>
            <button
              onClick={detectLocation}
              className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1"
            >
              <MapPin size={13} /> استخدام GPS
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {MAJOR_CITIES.map(city => (
              <button
                key={city.name}
                onClick={() => selectCity(city)}
                className={`p-2.5 rounded-xl text-xs font-bold text-right border transition-colors ${coords?.name === city.name ? 'bg-amber-700 text-white border-amber-700' : 'bg-amber-50/50 dark:bg-amber-900/20 text-amber-950 dark:text-amber-100 border-amber-200/50 dark:border-amber-800/40 hover:bg-amber-100/80 dark:hover:bg-amber-900/40'}`}
              >
                {city.name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white/95 dark:bg-[#171412]/95 p-6 sm:p-10 rounded-2xl shadow-sm border border-amber-200/50 dark:border-amber-900/40 flex flex-col items-center space-y-8 relative overflow-hidden">
        {error && !coords ? (
          <div className="flex flex-col items-center text-center space-y-3 text-amber-800 dark:text-amber-200 p-6 bg-amber-50/70 dark:bg-amber-900/15 rounded-2xl border border-amber-200/70 dark:border-amber-800/40 w-full">
            <AlertCircle size={36} className="text-amber-600 dark:text-amber-400" />
            <p className="text-sm sm:text-base font-bold">{error}</p>
            <button
              onClick={detectLocation}
              className="h-9 px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold transition-colors"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : !coords ? (
          <div className="flex flex-col items-center space-y-4 py-8 text-center">
            <div className="w-10 h-10 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm sm:text-base text-amber-800 dark:text-amber-200 font-medium">جاري تحديد موقعك...</p>
            <button
              onClick={() => setShowCitySelector(true)}
              className="text-xs font-bold text-amber-700 dark:text-amber-400 hover:underline"
            >
              أو اختر مدينتك يدوياً
            </button>
          </div>
        ) : (
          <>
            <div className="relative w-64 h-64 sm:w-72 sm:h-72">
              <div className="absolute inset-0 border-4 border-amber-100 dark:border-amber-900/40 rounded-full" />

              <motion.div
                className="absolute inset-0 flex items-center justify-center"
                animate={{ rotate: -heading }}
                transition={{ type: 'spring', stiffness: 50 }}
              >
                <Compass size={220} className="text-amber-200 dark:text-amber-900/30" strokeWidth={0.6} />

                {qiblaAngle !== null && (
                  <motion.div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{ rotate: qiblaAngle }}
                  >
                    <div className="relative h-full w-1 flex justify-center">
                      <div className="absolute top-0 w-8 h-8 bg-amber-600 rounded-full shadow-md flex items-center justify-center -translate-y-3">
                        <Navigation size={15} className="text-white fill-current" />
                      </div>
                      <div className="w-1 h-1/2 bg-gradient-to-b from-amber-600 to-transparent" />
                    </div>
                  </motion.div>
                )}
              </motion.div>

              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-3.5 h-3.5 bg-amber-800 dark:bg-amber-200 rounded-full shadow z-10 border-2 border-white dark:border-stone-900" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full tabular-nums">
              <div className="p-4 bg-amber-50/70 dark:bg-amber-900/20 rounded-xl border border-amber-100 dark:border-amber-800/40 text-center">
                <div className="text-xs text-amber-700 dark:text-amber-400 mb-1 flex items-center justify-center gap-1">
                  <MapPin size={12} /> {coords.name || 'موقعك الحالي'}
                </div>
                <div className="font-bold text-sm text-amber-950 dark:text-amber-100 font-mono" dir="ltr">
                  {coords.lat.toFixed(4)}° N, {coords.lng.toFixed(4)}° E
                </div>
              </div>
              <div className="p-4 bg-amber-50/70 dark:bg-amber-900/20 rounded-xl border border-amber-100 dark:border-amber-800/40 text-center">
                <div className="text-xs text-amber-700 dark:text-amber-400 mb-1">زاوية القبلة</div>
                <div className="font-bold text-sm text-amber-950 dark:text-amber-100 font-mono">
                  {qiblaAngle?.toFixed(1)}° من الشمال
                </div>
              </div>
            </div>

            <p className="text-center text-amber-800/70 dark:text-amber-300/60 text-xs">
              دقة البوصلة تعتمد على حساسات جهازك؛ يُنصح بتحريك الجهاز على شكل رقم (8) للمعايرة.
            </p>
          </>
        )}
      </div>
    </div>
  );
};
