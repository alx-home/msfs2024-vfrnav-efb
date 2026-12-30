/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright © 2024 Alexandre GARCIN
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

import { MVT } from "ol/format";
import { OlLayer, OlLayerProp } from "./OlLayer";
import { useMemo, useRef } from "react";
import VectorTileLayer from "ol/layer/VectorTile";
import VectorTileSource from 'ol/source/VectorTile';
import { Feature, Map as OlMap, Tile, VectorTile } from "ol";
import { FeatureLike } from "ol/Feature";
import Style from "ol/style/Style";
import { Coordinate } from "ol/coordinate";
import { MultiLineString, Point } from "ol/geom";
import { createXYZ } from "ol/tilegrid";
import windTurbineImg from '@efb-images/wind_turbine.svg'
import towerImg from '@efb-images/tower.svg'
import { useSettings } from "@Settings/SettingsStore";
import { useMapSettings } from "@pages/Map/MapSettings";
import { useTranslation } from "@shared/i18n/I18nContext";

const Norm = (coord: Coordinate) => Math.sqrt(Math.pow(coord[0], 2) + Math.pow(coord[0], 1))
const inExtend = (coord: Coordinate, extend: number[]) => (coord[0] >= extend[0]) && (coord[0] <= extend[2])
  && (coord[1] >= extend[1]) && (coord[1] <= extend[OPEN_AIP_EXTENT_COORDS])

const OPEN_AIP_RESOLUTION_DIVIDER = 20;
const OPEN_AIP_DASH_LONG = 40;
const OPEN_AIP_DASH_SHORT = 8;
const OPEN_AIP_DASH_GAP = 25;
const EXTENT_BOTTOM_INDEX = 3;
const OPEN_AIP_DASH_HIGHLIGHT = [OPEN_AIP_DASH_LONG, OPEN_AIP_DASH_GAP];
const OPEN_AIP_DASH_HIGHLIGHT_BASE = [OPEN_AIP_DASH_SHORT, OPEN_AIP_DASH_GAP];
const OPEN_AIP_LOW_Z = 12;
const OPEN_AIP_LOW_Z_SCALE = 0.2;
const OPEN_AIP_WIDTH = 40;
const OPEN_AIP_HEIGHT = 70;
const OPEN_AIP_HEIGHT_LOW = 55;
const OPEN_AIP_LABEL_OFFSET = -15;
const OPEN_AIP_MIN_ZOOM_BORDER = 9;
const OPEN_AIP_LINE_WIDTH_MIN = 3;
const OPEN_AIP_LINE_WIDTH = 8;
const OPEN_AIP_LINE_WIDTH_MATZ = 15;
const OPEN_AIP_LINE_WIDTH_MAX = 30;
const OPEN_AIP_TILE_ZOOM_MIN = 6;
const OPEN_AIP_OBSTACLE_TILE_ZOOM_MIN = 9;

const OPEN_AIP_EXTENT_COORDS = 3;
const OPEN_AIP_RED_STROKE = 'rgba(255, 0, 0, 1)';
const OPEN_AIP_BLACK_STROKE = 'rgba(0, 0, 0, 1)';
const OPEN_AIP_BLUE_STROKE = 'rgba(14, 72, 131, 1)';
const ALLOWED_OPEN_AIP_TYPES = new Set([
  'prohibited', 'restricted', 'danger', 'ctr', 'tma', 'fir', 'fis_sector', 'atz', 'matz',
  'overflight_restriction', 'rmz', 'wind_turbine', 'obstacle', 'tower', 'chimney', 'building'
]);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TileFeatureProps = Record<string, any>;
type FlatObstacle = { flatCoordinates_: number[] };
type FlatPolyline = { flatCoordinates_: number[], ends_: number[] };

const isTileFeatureAllowed = (properties: TileFeatureProps, tile: VectorTile<Feature>): boolean => {
  if (!ALLOWED_OPEN_AIP_TYPES.has(properties['type'])) {
    return false;
  }

  const zoom = tile.getTileCoord()[0];
  if (properties['layer'] === 'obstacles') {
    return zoom > OPEN_AIP_OBSTACLE_TILE_ZOOM_MIN;
  }

  return ['airspaces', 'airspaces_border_offset_2x'].includes(properties['layer'])
    && zoom > OPEN_AIP_TILE_ZOOM_MIN;
};

const convertOpenAipFeature = (feature: Feature, tile: VectorTile<Feature>, texts: Map<string, { source_id: string, text: string[][] }>): Feature => {
  const properties = feature.getProperties() as TileFeatureProps;
  const newFeature = new Feature();

  if (properties['layer'] === 'obstacles') {
    const obstacleCoords = (feature as unknown as FlatObstacle).flatCoordinates_ as unknown as Coordinate;

    newFeature.setProperties({
      ...properties,
      geometry: new Point(obstacleCoords),
      tileExtent: tile.extent,
      zIndex: tile.getTileCoord()[0],
      xTile: tile.getTileCoord()[1],
      yTile: tile.getTileCoord()[2]
    });

    return newFeature;
  }

  const flat = feature as unknown as FlatPolyline;
  const lineCoords = flat.flatCoordinates_.reduce((result: Coordinate[][], value, index) => {
    if (index === 0 || flat.ends_.includes(index)) {
      result.push([]);
    }

    const lastCoords = result.at(-1)!;
    if (index & 1) {
      lastCoords.at(-1)![1] = value;
    } else {
      lastCoords[lastCoords.length] = [value, 0];
    }

    return result;
  }, []);

  newFeature.setProperties({
    ...properties,
    geometry: new MultiLineString(lineCoords),
    tileExtent: tile.extent,
    zIndex: tile.getTileCoord()[0],
    xTile: tile.getTileCoord()[1],
    yTile: tile.getTileCoord()[2],
    texts
  });

  return newFeature;
};

const applyOpenAipStyle = (styleContext: CanvasRenderingContext2D, flags: {
  isCtr: boolean, isCtrTma: boolean, isFir: boolean, isSiv: boolean, isOverflight: boolean,
  isRmz: boolean, isMatz: boolean, zRatio: number, properties: TileFeatureProps
}) => {
  if (flags.isCtrTma) {
    if (flags.isCtr) {
      styleContext.setLineDash([60 * flags.zRatio, 10 * flags.zRatio]);
    }

    const classType = flags.properties['icao_class'];
    styleContext.fillStyle = ['a', 'b', 'c', 'd'].includes(classType)
      ? 'rgba(115, 142, 195, 0.6)'
      : 'rgba(180, 204, 232, 0.6)';
    styleContext.strokeStyle = OPEN_AIP_BLUE_STROKE;

    return;
  }

  if (flags.isFir) {
    styleContext.strokeStyle = OPEN_AIP_BLACK_STROKE;
    return;
  }

  if (flags.isSiv) {
    styleContext.strokeStyle = 'rgba(0, 92, 32, 1)';
    styleContext.setLineDash([4 * flags.zRatio, 10 * flags.zRatio]);
    return;
  }

  if (flags.isOverflight) {
    styleContext.strokeStyle = OPEN_AIP_RED_STROKE;
    return;
  }

  if (flags.isRmz) {
    styleContext.strokeStyle = OPEN_AIP_BLACK_STROKE;
    styleContext.setLineDash([OPEN_AIP_DASH_HIGHLIGHT[0] * flags.zRatio, 10 * flags.zRatio, 10 * flags.zRatio, 10 * flags.zRatio]);
    return;
  }

  if (flags.isMatz) {
    styleContext.strokeStyle = OPEN_AIP_BLUE_STROKE;
    styleContext.setLineDash([OPEN_AIP_DASH_HIGHLIGHT_BASE[0] * flags.zRatio, OPEN_AIP_DASH_HIGHLIGHT_BASE[1] * flags.zRatio]);
    return;
  }

  styleContext.fillStyle = 'rgba(255, 0, 0, 0.2)';
  styleContext.strokeStyle = 'rgba(255, 0, 0, 1)';
};

const getTileExtent = (properties: TileFeatureProps, map: OlMap): number[] => {
  const extent = properties['tileExtent'] as number[];
  const [topLeftX, topLeftY] = map.getPixelFromCoordinate([extent[0], extent[OPEN_AIP_EXTENT_COORDS]]);
  const [bottomRightX, bottomRightY] = map.getPixelFromCoordinate([extent[2], extent[1]]);
  return [topLeftX, topLeftY, bottomRightX, bottomRightY];
};

const getSegmentLabelPosition = (
  element: Coordinate[],
  index: number,
  tileExtent: number[]
): [number[], number, number] | undefined => {
  const center = [(element[index][0] + element[index + 1][0]) / 2, (element[index][1] + element[index + 1][1]) / 2];
  if (!inExtend(center, tileExtent)) {
    return undefined;
  }

  let angle = Math.atan2(element[index][1] - element[index + 1][1], element[index][0] - element[index + 1][0]);
  let way = 1;
  if ((angle > Math.PI / 2) || (angle < -Math.PI / 2)) {
    angle += Math.PI;
    way = -1;
  }

  return [center, angle, way];
};

const getAirspaceLabelPosition = (properties: TileFeatureProps, coordsParam: Coordinate[][]): [number[], number, number] | undefined => {
  const tileExtent = properties['tileExtent'];

  for (const element of coordsParam) {
    for (let index = 0; index < element.length - 1; ++index) {
      const position = getSegmentLabelPosition(element, index, tileExtent);
      if (position) {
        return position;
      }
    }
  }

  return undefined;
};

const formatLimit = (unit: unknown, value: unknown, referenceDatum?: unknown): string => {
  if (referenceDatum === 'GND') {
    return 'GND';
  }

  return unit === 'FL' ? `FL${value}` : String(value);
};

const getAirspaceLabelText = (properties: TileFeatureProps, isCtrTma: boolean): string[] => {
  const firstText = properties['name'] + (isCtrTma ? ' / ' + properties['icao_class'].toUpperCase() : '');
  const lowerText = formatLimit(
    properties['lower_limit_unit'],
    properties['lower_limit_value'],
    properties['lower_limit_reference_datum']
  );
  const upperText = formatLimit(properties['upper_limit_unit'], properties['upper_limit_value']);

  return [firstText, `${lowerText} / ${upperText}`];
};

const getLabelTextEntry = (properties: TileFeatureProps, coords: number[], way: number) => {
  const texts = properties['texts'] as Map<string, { source_id: string, text: string[][] }>;
  const key = `${Math.floor(coords[0] / 100)} ${Math.floor(coords[1] / 100)} ${way.toString()}`;
  const existingText = texts.get(key);
  if (existingText) {
    return { key, existingText, owner: existingText.source_id === properties['source_id'] };
  }

  const createdText = { source_id: properties['source_id'], text: [] as string[][] };
  texts.set(key, createdText);
  return { key, existingText: createdText, owner: true };
};

const addAirspaceLabelText = (
  properties: TileFeatureProps,
  flags: { isCtrTma: boolean },
  text: string[][]
) => {
  const firstText = properties['name'] + (flags.isCtrTma ? ' / ' + properties['icao_class'].toUpperCase() : '');
  if (!text.some(value => value[0] === firstText)) {
    text.push(getAirspaceLabelText(properties, flags.isCtrTma));
  }
};

const drawAirspaceLabel = (
  ctx: CanvasRenderingContext2D,
  coords: number[],
  angle: number,
  way: number,
  zRatio: number,
  text: string[][],
  textSettings: { borderSize: number, minSize: number, color: { red: number, green: number, blue: number, alpha: number } }
) => {
  ctx.lineWidth = Math.floor(textSettings.borderSize);
  ctx.font = `900 ${textSettings.minSize * zRatio}px Inter-bold, sans-serif`;
  ctx.textAlign = "center";
  ctx.translate(coords[0], coords[1]);
  const trans = OPEN_AIP_LABEL_OFFSET * zRatio * way;
  ctx.rotate(angle);
  ctx.translate(0, trans);
  ctx.fillStyle = `rgba(${textSettings.color.red.toFixed(0)}, ${textSettings.color.green.toFixed(0)}, ${textSettings.color.blue.toFixed(0)}, ${textSettings.color.alpha})`;

  for (const currentText of text) {
    ctx.fillText(currentText[trans > 0 ? 0 : 1], 0, 0);
    ctx.translate(0, trans);
    ctx.fillText(currentText[trans > 0 ? 1 : 0], 0, 0);
    ctx.translate(0, trans);
  }
};

const renderAirspaceLabels = (
  ctx: CanvasRenderingContext2D,
  coordsParam: Coordinate[][],
  properties: TileFeatureProps,
  flags: { isCtrTma: boolean },
  zRatio: number,
  textSettings: { borderSize: number, minSize: number, color: { red: number, green: number, blue: number, alpha: number } }
) => {
  const coordsResult = getAirspaceLabelPosition(properties, coordsParam);
  if (!coordsResult) {
    return;
  }

  const [coords, angle, way] = coordsResult;
  const { existingText, owner } = getLabelTextEntry(properties, coords, way);
  addAirspaceLabelText(properties, flags, existingText.text);
  if (owner) {
    drawAirspaceLabel(ctx, coords, angle, way, zRatio, existingText.text, textSettings);
  }
};

const drawOpenAipBorder = (
  ctx: CanvasRenderingContext2D, coordsParam: Coordinate[][], properties: TileFeatureProps,
  tileExtent: number[], flags: { isProhibited: boolean, isRestricted: boolean, isDanger: boolean, isCtrTma: boolean },
  setStyle: (_styleContext: CanvasRenderingContext2D) => void
) => {
  ctx.beginPath();
  for (const coords of coordsParam) {
    ctx.moveTo(coords[0][0], coords[0][1]);
    for (let index = 1; index < coords.length; ++index) {
      ctx.lineTo(coords[index][0], coords[index][1]);
    }
  }
  ctx.clip('evenodd');

  const hasAlertStyle = [flags.isProhibited, flags.isDanger, flags.isRestricted, flags.isCtrTma].some(Boolean);
  if (!(properties['zIndex'] > 8 && hasAlertStyle)) {
    return;
  }

  const tileWidth = tileExtent[2] - tileExtent[0];
  const tileHeight = tileExtent[EXTENT_BOTTOM_INDEX] - tileExtent[1];
  const borderCanvas = document.createElement('canvas');
  borderCanvas.width = tileWidth;
  borderCanvas.height = tileHeight;

  const borderContext = borderCanvas.getContext('2d')!;
  setStyle(borderContext);

  if ([flags.isDanger, flags.isCtrTma].some(Boolean)) {
    borderContext.fillRect(0, 0, tileWidth, tileHeight);
  }

  if ([flags.isProhibited, flags.isRestricted, flags.isDanger].some(Boolean)) {
    drawOpenAipHatch(borderContext, tileWidth, tileHeight, flags.isProhibited);
  }

  ctx.drawImage(borderCanvas, tileExtent[0], tileExtent[1]);
};

const drawOpenAipHatch = (
  ctx: CanvasRenderingContext2D,
  tileWidth: number,
  tileHeight: number,
  isProhibited: boolean
) => {
  const length = Norm([tileWidth, tileHeight]);
  const size = isProhibited ? 4 : 2;
  let numStep = Math.floor(length / (2 * size));
  if ((numStep & 1) === 1) {
    numStep -= 1;
  }

  ctx.lineWidth = 2;
  ctx.strokeStyle = OPEN_AIP_RED_STROKE;
  const delta = 1 / numStep;

  for (let pos = 0; pos < 1; pos += delta) {
    ctx.beginPath();
    ctx.moveTo(tileWidth * 2 * pos, 0);
    ctx.lineTo(0, tileHeight * 2 * pos);
    ctx.stroke();

    if (isProhibited) {
      ctx.beginPath();
      ctx.moveTo(tileWidth * (1 - 2 * pos), 0);
      ctx.lineTo(tileWidth, tileHeight * 2 * pos);
      ctx.stroke();
    }
  }
};

type OpenAipAirspaceRender = {
  tileExtent: number[],
  setStyle: (_styleContext: CanvasRenderingContext2D) => void,
  textSettings: { borderSize: number, minSize: number, color: { red: number, green: number, blue: number, alpha: number } }
};

const drawOpenAipAirspace = (
  ctx: CanvasRenderingContext2D, coordsParam: Coordinate[][], properties: TileFeatureProps,
  zRatio: number, flags: {
    isProhibited: boolean, isCtr: boolean, isRmz: boolean, isOverflight: boolean,
    isMatz: boolean, isControlledAirspace: boolean, isRegulatedAirspace: boolean, isCtrTma: boolean, isDanger: boolean, isRestricted: boolean
  },
  render: OpenAipAirspaceRender
) => {
  const { tileExtent, setStyle, textSettings } = render;
  ctx.save();
  const showsLabels = [flags.isControlledAirspace, flags.isRegulatedAirspace].some(Boolean)
    && properties['layer'] === 'airspaces'
    && properties['zIndex'] > OPEN_AIP_MIN_ZOOM_BORDER;
  if (showsLabels) {
    ctx.save();
    renderAirspaceLabels(ctx, coordsParam, properties, flags, zRatio, textSettings);
    ctx.restore();
  }

  ctx.beginPath();
  ctx.moveTo(tileExtent[0], tileExtent[1]);
  ctx.lineTo(tileExtent[2], tileExtent[1]);
  ctx.lineTo(tileExtent[2], tileExtent[EXTENT_BOTTOM_INDEX]);
  ctx.lineTo(tileExtent[0], tileExtent[EXTENT_BOTTOM_INDEX]);
  ctx.clip();
  setStyle(ctx);

  if (properties['layer'] === 'airspaces_border_offset_2x') {
    drawOpenAipBorder(ctx, coordsParam, properties, tileExtent, flags, setStyle);
  } else if (properties['layer'] === 'airspaces') {
    drawOpenAipAirspaceShapes(ctx, coordsParam, zRatio, flags);
  }

  ctx.restore();
};

const drawOpenAipAirspaceShapes = (
  ctx: CanvasRenderingContext2D,
  coordsParam: Coordinate[][],
  zRatio: number,
  flags: { isProhibited: boolean, isCtr: boolean, isRmz: boolean, isOverflight: boolean, isMatz: boolean }
) => {
  if (flags.isProhibited) {
    for (const coords of coordsParam) {
      tracePath(ctx, coords);
      ctx.fill();
    }
  }

  let baseLineWidth = OPEN_AIP_LINE_WIDTH_MIN;
  if (flags.isCtr || flags.isRmz || flags.isOverflight) {
    baseLineWidth = OPEN_AIP_LINE_WIDTH;
  } else if (flags.isMatz) {
    baseLineWidth = OPEN_AIP_LINE_WIDTH_MATZ;
  }

  ctx.lineWidth = Math.min(OPEN_AIP_LINE_WIDTH_MAX, baseLineWidth * zRatio);
  for (const coords of coordsParam) {
    tracePath(ctx, coords);
    ctx.stroke();
  }
};

const tracePath = (ctx: CanvasRenderingContext2D, coords: Coordinate[]) => {
  ctx.beginPath();
  ctx.moveTo(coords[0][0], coords[0][1]);
  for (let index = 1; index < coords.length; ++index) {
    ctx.lineTo(coords[index][0], coords[index][1]);
  }
};

const renderOpenAipFeature = (
  coordsParam: Coordinate[] | Coordinate[][], state: { context: CanvasRenderingContext2D },
  map: OlMap,
  properties: TileFeatureProps,
  flags: OpenAipFlags,
  images: { windTurbine: { current: HTMLImageElement | null }, tower: { current: HTMLImageElement | null } },
  textSettings: TextSettings
) => {
  const ctx = state.context;
  const view = map.getView();
  const zRatio = (1000 / view.getResolution()!) / OPEN_AIP_RESOLUTION_DIVIDER;

  if (flags.isWindTurbine || flags.isTower) {
    drawOpenAipObstacle(ctx, coordsParam as unknown as Coordinate, properties, flags, images, zRatio);
    return;
  }

  const setStyle = (styleContext: CanvasRenderingContext2D) => applyOpenAipStyle(styleContext, { ...flags, zRatio, properties });
  const tileExtent = getTileExtent(properties, map);
  drawOpenAipAirspace(ctx, coordsParam as Coordinate[][], properties, zRatio, flags, { tileExtent, setStyle, textSettings });
};

const drawOpenAipObstacle = (
  ctx: CanvasRenderingContext2D,
  coord: Coordinate,
  properties: TileFeatureProps,
  flags: OpenAipFlags,
  images: { windTurbine: { current: HTMLImageElement | null }, tower: { current: HTMLImageElement | null } },
  zRatio: number
) => {
  const ratio = zRatio * (properties['zIndex'] > OPEN_AIP_LOW_Z ? OPEN_AIP_LOW_Z_SCALE : 1);
  const width = OPEN_AIP_WIDTH * ratio;
  const height = (flags.isTower ? OPEN_AIP_HEIGHT_LOW : OPEN_AIP_HEIGHT) * ratio;
  const image = (flags.isTower ? images.tower.current : images.windTurbine.current)!;
  ctx.drawImage(image, coord[0] - width / 2, coord[1] - height, width, height);
};

type TextSettings = { borderSize: number, minSize: number, color: { red: number, green: number, blue: number, alpha: number } };

type OpenAipFlags = {
  isCtr: boolean, isCtrTma: boolean, isFir: boolean, isSiv: boolean, isOverflight: boolean,
  isRmz: boolean, isMatz: boolean, isProhibited: boolean, isRestricted: boolean, isDanger: boolean,
  isControlledAirspace: boolean, isRegulatedAirspace: boolean, isWindTurbine: boolean, isTower: boolean,
  isBorder: boolean
};

const hasOpenAipStyle = (flags: OpenAipFlags): boolean =>
  [flags.isRegulatedAirspace, flags.isControlledAirspace, flags.isFir, flags.isOverflight,
  flags.isMatz, flags.isWindTurbine, flags.isTower].some(Boolean);

const renderOpenAipStyle = (
  feature: FeatureLike,
  map: OlMap,
  textSettings: TextSettings,
  images: { windTurbine: { current: HTMLImageElement | null }, tower: { current: HTMLImageElement | null } }
) => {
  const properties = feature.getProperties() as TileFeatureProps;
  const type = properties['type'];
  const isCtr = type === 'ctr';
  const isTma = type === 'tma';
  const isCtrTma = isCtr || isTma;
  const isProhibited = type === 'prohibited';
  const isRestricted = type === 'restricted';
  const isDanger = type === 'danger';
  const isSiv = type === 'fis_sector';
  const isRmz = type === 'rmz';
  const isMatz = type === 'atz' || type === 'matz';
  const isFir = type === 'fir';
  const isOverflight = type === 'overflight_restriction';
  const isWindTurbine = type === 'wind_turbine';
  const isTower = ['building', 'tower', 'chimney', 'obstacle'].includes(type);
  const isControlledAirspace = isCtrTma || isSiv || isRmz;
  const isRegulatedAirspace = isProhibited || isRestricted || isDanger;
  const flags: OpenAipFlags = {
    isBorder: properties['layer'] === 'airspaces_border_offset_2x',
    isProhibited, isRestricted, isDanger, isCtrTma, isFir, isSiv, isRmz, isMatz,
    isOverflight, isWindTurbine, isTower,
    isControlledAirspace, isRegulatedAirspace,
    isCtr
  };

  if (!hasOpenAipStyle(flags)) {
    return undefined;
  }

  return new Style({
    renderer: (coordsParam, state) => renderOpenAipFeature(coordsParam as Coordinate[] | Coordinate[][], state, map, properties, flags, images, textSettings)
  });
};

const createOpenAipTileLoadFunction = () => (tileParam: Tile, urlParam: string) => {
  const tile = tileParam as unknown as VectorTile<Feature>;
  tile.setLoader(async (extent, _, projection) => {
    const response = await fetch(urlParam, { headers: [["x-openaip-api-key", "bf2df3ae9c5c969fe269d1418df194f2"]] });
    const data = await response.arrayBuffer();
    const format = tile.getFormat();
    const texts = new Map<string, { source_id: string, text: string[][] }>();
    const features = format.readFeatures(data, { featureProjection: projection, extent })
      .filter(feature => isTileFeatureAllowed(feature.getProperties(), tile))
      .map(feature => convertOpenAipFeature(feature, tile, texts));
    tile.setFeatures(features);
  });
};

export const OpenAip = ({
  opacity,
  url,
  order,
  active,
  minZoom,
  maxZoom,
  clipAera
}: OlLayerProp & {
  url?: string,
  opacity?: number
}) => {
  const { t } = useTranslation();
  const map = useMapSettings(settings => settings.map);
  const windTurbine = useRef<HTMLImageElement | null>(null);
  const tower = useRef<HTMLImageElement | null>(null);
  const textSettings = useSettings(settings => settings.map.text);

  // The style callback is invoked by OpenLayers while rendering the map, never during a
  // React render, so reading the icon refs inside it is safe.
  // eslint-disable-next-line react-hooks/refs
  const source = useMemo(() => new VectorTileLayer({
    declutter: true,
    style: (feature: FeatureLike) => renderOpenAipStyle(feature, map, textSettings, { windTurbine, tower }),
    source: new VectorTileSource({
      format: new MVT(),
      tileGrid: createXYZ({ maxZoom: 19 }),
      tileLoadFunction: createOpenAipTileLoadFunction(),
      url
    })
  }), [map, textSettings, url]);


  return <>
    <div className="hidden">
      <img ref={windTurbine} src={windTurbineImg} alt={t('layers.openAip.helipad')} />
      <img ref={tower} src={towerImg} alt={t('layers.openAip.helipad')} />
    </div>
    <OlLayer source={source} opacity={opacity} order={order} active={active} minZoom={minZoom} maxZoom={maxZoom} clipAera={clipAera} />
  </>;
};