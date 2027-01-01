// Carte gratuite (OpenStreetMap + Leaflet) qui montre le livreur en direct.
import { type ComponentType, type Ref, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

type WebViewHandle = { injectJavaScript: (js: string) => void };
// Les types de react-native-webview ne suivent pas encore React 19 : on décrit ici les props utilisées.
const WV = WebView as unknown as ComponentType<{
  ref?: Ref<WebViewHandle>;
  originWhitelist: string[];
  source: { html: string; baseUrl: string };
  onLoadEnd: () => void;
  javaScriptEnabled: boolean;
  scrollEnabled: boolean;
}>;

const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;background:#EEF0F2;font-family:sans-serif}
.pin{width:30px;height:30px;border-radius:50% 50% 50% 0;background:#E8213B;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35)}
.pin:after{content:'';position:absolute;width:10px;height:10px;border-radius:50%;background:#fff;left:7px;top:7px}
.me{position:relative;width:40px;height:40px}
.me .ring{position:absolute;inset:0;border-radius:50%;background:rgba(232,33,59,.25);animation:p 1.8s ease-out infinite}
.me .dot{position:absolute;left:6px;top:6px;width:28px;height:28px;border-radius:50%;background:#E8213B;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center}
@keyframes p{0%{transform:scale(.6);opacity:1}100%{transform:scale(1.6);opacity:0}}
.leaflet-control-zoom a{width:34px;height:34px;line-height:34px;border-radius:10px!important;border:none!important;box-shadow:0 2px 6px rgba(0,0,0,.2)}
.leaflet-control-zoom{border:none!important;display:flex;flex-direction:column;gap:6px}
#fit{position:absolute;right:10px;bottom:22px;z-index:999;width:36px;height:36px;border-radius:18px;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center}
</style>
</head><body><div id="m"></div><div id="fit" onclick="fit(true)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#191919" stroke-width="2.2"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg></div><script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([9.6412,-13.5784],13);
L.control.zoom({position:'topright'}).addTo(map);
L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',{maxZoom:19,subdomains:'abcd',attribution:'© OpenStreetMap © CARTO'}).addTo(map);
var mk=null,dk=null,ln=null;
var moto='<svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><circle cx="5.5" cy="17" r="3" fill="none" stroke="#fff" stroke-width="2"/><circle cx="18.5" cy="17" r="3" fill="none" stroke="#fff" stroke-width="2"/><path d="M9 17h6l-3-6h4l2 3M12 11 10 7H7"  fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';
function line(){if(mk&&dk){var p=[mk.getLatLng(),dk.getLatLng()];if(ln)ln.setLatLngs(p);else ln=L.polyline(p,{color:'#E8213B',weight:4,opacity:.8,dashArray:'8 8'}).addTo(map);}}
function fit(force){if(mk&&dk){map.fitBounds(L.latLngBounds([mk.getLatLng(),dk.getLatLng()]).pad(0.35));}else if(force){var x=mk||dk;if(x)map.setView(x.getLatLng(),15);}}
window.setDest=function(q){if(!q)return;fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q='+encodeURIComponent(q)).then(function(r){return r.json()}).then(function(a){if(!a||!a[0])return;
var ll=[parseFloat(a[0].lat),parseFloat(a[0].lon)];var ic=L.divIcon({className:'',html:'<div class="pin"></div>',iconSize:[30,30],iconAnchor:[15,30]});
if(dk)dk.setLatLng(ll);else dk=L.marker(ll,{icon:ic}).addTo(map);line();if(mk)fit();else map.setView(ll,15);}).catch(function(){});};
window.setPos=function(lat,lng){var ic=L.divIcon({className:'',html:'<div class="me"><div class="ring"></div><div class="dot">'+moto+'</div></div>',iconSize:[40,40],iconAnchor:[20,20]});
if(!mk){mk=L.marker([lat,lng],{icon:ic}).addTo(map);if(dk)fit();else map.setView([lat,lng],15);}else{mk.setLatLng([lat,lng]);if(!dk)map.panTo([lat,lng]);}line();};
</script></body></html>`;

/** `dest` : adresse du client, placée sur la carte (point bleu) avec la position du livreur (moto orange). */
export function LiveMap({ lat, lng, dest, height = 220 }: { lat?: number | null; lng?: number | null; dest?: string; height?: number }) {
  const ref = useRef<WebViewHandle>(null);
  const ready = useRef(false);
  const posJs = lat != null && lng != null ? `window.setPos(${lat},${lng});` : '';
  const destJs = dest ? `window.setDest(${JSON.stringify(dest)});` : '';
  useEffect(() => {
    if (ready.current && posJs) ref.current?.injectJavaScript(`${posJs}true;`);
  }, [posJs]);
  useEffect(() => {
    if (ready.current && destJs) ref.current?.injectJavaScript(`${destJs}true;`);
  }, [destJs]);
  return (
    <View style={{ height, borderRadius: 16, overflow: 'hidden' }}>
      <WV
        ref={ref}
        originWhitelist={['*']}
        source={{ html: HTML, baseUrl: 'https://bitiki.app' }}
        onLoadEnd={() => {
          ready.current = true;
          ref.current?.injectJavaScript(`${destJs}${posJs}true;`);
        }}
        javaScriptEnabled
        scrollEnabled={false}
      />
    </View>
  );
}
