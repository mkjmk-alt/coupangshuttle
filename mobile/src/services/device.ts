import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Share } from '@capacitor/share';
import type { LocationPoint, ShuttleStop } from '../types';
import { parseCoordinates } from './mapProvider.mjs';

export async function getCurrentLocation(): Promise<LocationPoint> {
  if (Capacitor.isNativePlatform()) {
    const position = await Geolocation.getCurrentPosition({
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 60000,
    });
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  }

  if (!navigator.geolocation) throw new Error('이 기기에서는 위치 기능을 사용할 수 없습니다.');
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      (error) => reject(new Error(error.message || '현재 위치를 확인하지 못했습니다.')),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  });
}

export async function shareContent(title: string, text: string, url: string) {
  if (Capacitor.isNativePlatform()) {
    await Share.share({ title, text, url, dialogTitle: '셔틀 정보 공유' });
    return;
  }
  if (navigator.share) {
    await navigator.share({ title, text, url });
    return;
  }
  await navigator.clipboard?.writeText(`${text}\n${url}`);
}

export async function copyText(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

export function openDirections(stop: ShuttleStop) {
  const name = encodeURIComponent(stop.Name || '정류장');
  const coordinates = parseCoordinates(stop.Latitude, stop.Longitude);
  const kakaoUrl = typeof stop['Kakao Map'] === 'string' ? stop['Kakao Map'] : '';
  const naverUrl = typeof stop['Naver Map'] === 'string' ? stop['Naver Map'] : '';
  const coordinateUrl = coordinates
    ? `https://map.kakao.com/link/map/${name},${coordinates.latitude},${coordinates.longitude}`
    : '';
  openExternal(kakaoUrl || coordinateUrl || naverUrl || `https://map.kakao.com/?q=${name}`);
}

export function openExternal(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}
