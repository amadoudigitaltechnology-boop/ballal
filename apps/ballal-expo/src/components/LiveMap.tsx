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
<style>html,body,#m{margin:0;height:100%;background:#E5E7EB}.dest{width:22px;height:22px;border-radius:50%;background:#1A56DB;border:4px solid #fff;box-shadow:0 0 0 6px rgba(26,86,219,.25)}.moto{background:#FF6A00;color:#fff;border:3px solid #fff;border-radius:50%;width:34px;height:34px;display:flex;align-items:center;justify-content:center;font:700 12px sans-serif;box-shadow:0 2px 6px rgba(0,0,0,.35)}</style>
</head><body><div id="m"></div><script>
var map=L.map('m',{zoomControl:false,attributionControl:true}).setView([9.6412,-13.5784],13);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var mk=null,dk=null;
function fit(){if(mk&&dk){map.fitBounds(L.latLngBounds([mk.getLatLng(),dk.getLatLng()]).pad(0.3));}}
window.setDest=function(q){if(!q)return;fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q='+encodeURIComponent(q)).then(function(r){return r.json()}).then(function(a){if(!a||!a[0])return;
var ll=[parseFloat(a[0].lat),parseFloat(a[0].lon)];var ic=L.divIcon({className:'',html:'<div class="dest"></div>',iconSize:[22,22],iconAnchor:[11,11]});
if(dk)dk.setLatLng(ll);else dk=L.marker(ll,{icon:ic}).addTo(map);if(mk)fit();else map.setView(ll,15);}).catch(function(){});};
window.setPos=function(lat,lng){var ic=L.divIcon({className:'',html:'<div class="moto">GO</div>',iconSize:[34,34],iconAnchor:[17,17]});
if(!mk){mk=L.marker([lat,lng],{icon:ic}).addTo(map);if(dk)fit();else map.setView([lat,lng],15);}else{mk.setLatLng([lat,lng]);if(!dk)map.panTo([lat,lng]);}};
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
