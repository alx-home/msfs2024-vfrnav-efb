/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2026 Alexandre GARCIN
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the
 * GNU General Public License as published by the Free Software Foundation, version 3.
 *
 * This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
 * even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License along with this program. If
 * not, see <https://www.gnu.org/licenses/>.
 */

import type { LocaleMap } from "./types";

type GalleryText = {
  title: string; intro: string; previous: string; next: string; pause: string; play: string;
  image: string; source: string; error: string;
};

export const galleryText = {
  en: { title: "VFRNav in action", intro: "From flight planning to the cockpit: explore the add-on through its Flightsim.to screenshots.", previous: "Previous image", next: "Next image", pause: "Pause slideshow", play: "Play slideshow", image: "VFRNav screenshot", source: "Screenshots from Flightsim.to", error: "This image could not be loaded. Try the next image." },
  fr: { title: "VFRNav en action", intro: "De la préparation du vol au cockpit : découvrez l'extension avec ses captures Flightsim.to.", previous: "Image précédente", next: "Image suivante", pause: "Mettre en pause", play: "Lancer le diaporama", image: "Capture de VFRNav", source: "Captures issues de Flightsim.to", error: "Impossible de charger cette image. Essayez la suivante." },
  de: { title: "VFRNav in Aktion", intro: "Von der Flugplanung bis ins Cockpit: Entdecken Sie das Add-on mit seinen Flightsim.to-Bildern.", previous: "Vorheriges Bild", next: "Nächstes Bild", pause: "Diashow pausieren", play: "Diashow starten", image: "VFRNav-Bildschirmaufnahme", source: "Bilder von Flightsim.to", error: "Dieses Bild konnte nicht geladen werden. Versuchen Sie das nächste." },
  es: { title: "VFRNav en acción", intro: "De la planificación a la cabina: descubre el complemento con sus capturas de Flightsim.to.", previous: "Imagen anterior", next: "Imagen siguiente", pause: "Pausar presentación", play: "Reproducir presentación", image: "Captura de VFRNav", source: "Capturas de Flightsim.to", error: "No se pudo cargar esta imagen. Prueba la siguiente." },
  it: { title: "VFRNav in azione", intro: "Dalla pianificazione alla cabina: scopri l'add-on con le sue immagini di Flightsim.to.", previous: "Immagine precedente", next: "Immagine successiva", pause: "Pausa presentazione", play: "Avvia presentazione", image: "Schermata di VFRNav", source: "Immagini da Flightsim.to", error: "Impossibile caricare questa immagine. Prova la successiva." },
  ja: { title: "VFRNav の使用例", intro: "飛行計画からコックピットまで、Flightsim.to のスクリーンショットで機能をご覧ください。", previous: "前の画像", next: "次の画像", pause: "スライドショーを一時停止", play: "スライドショーを再生", image: "VFRNav スクリーンショット", source: "Flightsim.to のスクリーンショット", error: "画像を読み込めませんでした。次の画像をお試しください。" },
  nl: { title: "VFRNav in actie", intro: "Van vluchtplanning tot cockpit: ontdek de add-on met de schermafbeeldingen van Flightsim.to.", previous: "Vorige afbeelding", next: "Volgende afbeelding", pause: "Diavoorstelling pauzeren", play: "Diavoorstelling starten", image: "VFRNav-schermafbeelding", source: "Afbeeldingen van Flightsim.to", error: "Deze afbeelding kon niet worden geladen. Probeer de volgende." },
  pl: { title: "VFRNav w działaniu", intro: "Od planowania lotu do kokpitu: poznaj dodatek na zrzutach ekranu z Flightsim.to.", previous: "Poprzedni obraz", next: "Następny obraz", pause: "Wstrzymaj pokaz", play: "Uruchom pokaz", image: "Zrzut ekranu VFRNav", source: "Zrzuty z Flightsim.to", error: "Nie udało się wczytać obrazu. Spróbuj następnego." },
  pt: { title: "VFRNav em ação", intro: "Do planeamento ao cockpit: descubra o complemento com as imagens do Flightsim.to.", previous: "Imagem anterior", next: "Imagem seguinte", pause: "Pausar apresentação", play: "Iniciar apresentação", image: "Captura do VFRNav", source: "Imagens do Flightsim.to", error: "Não foi possível carregar esta imagem. Tente a seguinte." },
  "pt-BR": { title: "VFRNav em ação", intro: "Do planejamento à cabine: conheça o complemento com as imagens do Flightsim.to.", previous: "Imagem anterior", next: "Próxima imagem", pause: "Pausar apresentação", play: "Iniciar apresentação", image: "Captura do VFRNav", source: "Imagens do Flightsim.to", error: "Não foi possível carregar esta imagem. Tente a próxima." },
  ru: { title: "VFRNav в действии", intro: "От планирования до кабины: познакомьтесь с дополнением по снимкам с Flightsim.to.", previous: "Предыдущее изображение", next: "Следующее изображение", pause: "Приостановить показ", play: "Начать показ", image: "Снимок экрана VFRNav", source: "Снимки с Flightsim.to", error: "Не удалось загрузить изображение. Попробуйте следующее." },
  sv: { title: "VFRNav i praktiken", intro: "Från flygplanering till cockpit: upptäck tillägget med skärmbilder från Flightsim.to.", previous: "Föregående bild", next: "Nästa bild", pause: "Pausa bildspel", play: "Starta bildspel", image: "VFRNav-skärmbild", source: "Bilder från Flightsim.to", error: "Bilden kunde inte laddas. Prova nästa bild." },
  tr: { title: "VFRNav kullanımda", intro: "Uçuş planlamadan kokpite: Flightsim.to ekran görüntüleriyle eklentiyi keşfedin.", previous: "Önceki görsel", next: "Sonraki görsel", pause: "Slayt gösterisini duraklat", play: "Slayt gösterisini başlat", image: "VFRNav ekran görüntüsü", source: "Flightsim.to ekran görüntüleri", error: "Bu görsel yüklenemedi. Sonraki görseli deneyin." },
  "zh-CN": { title: "VFRNav 实际演示", intro: "从飞行计划到驾驶舱，通过 Flightsim.to 截图了解插件的功能。", previous: "上一张", next: "下一张", pause: "暂停幻灯片", play: "播放幻灯片", image: "VFRNav 截图", source: "截图来自 Flightsim.to", error: "无法加载此图片，请尝试下一张。" }
} satisfies LocaleMap<GalleryText>;
