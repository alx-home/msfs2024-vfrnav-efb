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
import { Feature, VectorTile } from "ol";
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
    style: feature => {
      const properties = feature.getProperties();

      const isProhibited = properties['type'] === 'prohibited'
      const isRestricted = properties['type'] === 'restricted'
      const isDanger = properties['type'] === 'danger'
      const isCtr = properties['type'] === 'ctr'
      const isTma = properties['type'] === 'tma'
      const isFir = properties['type'] === 'fir'
      const isSiv = properties['type'] === 'fis_sector'
      const isRmz = properties['type'] === 'rmz'
      const isMatz = (properties['type'] === 'atz' || properties['type'] === 'matz')
      const isOverflight = properties['type'] === 'overflight_restriction'
      const isCtrTma = isCtr || isTma
      const isWindTurbine = properties['type'] === "wind_turbine"
      const isTower = !!['building', "tower", 'chimney', "obstacle"].includes(properties['type'])
      const isBorder = properties['layer'] === 'airspaces_border_offset_2x';
      const isControlledAirspace = isCtrTma || isSiv || isRmz;
      const isRegulatedAirspace = isProhibited || isRestricted || isDanger;
      const hasStyle = [isRegulatedAirspace, isControlledAirspace, isFir, isOverflight, isMatz, isWindTurbine, isTower].some(Boolean);

      if (hasStyle) {
        return new Style({
          renderer: (coordsParam, state) => {
            const view = map.getView();
            const resolution = 1000 / view.getResolution()!;

            const zRatio = (resolution / OPEN_AIP_RESOLUTION_DIVIDER)


            const setStyle = (styleContext: CanvasRenderingContext2D) => {
              if (isCtrTma) {
                const classType = properties['icao_class'];

                if (isCtr) {
                  styleContext.setLineDash([60 * zRatio, 10 * zRatio]);
                }

                if (classType === "a" || classType === "b" || classType === "c" || classType === "d") {
                  styleContext.fillStyle = `rgba(115, 142, 195, 0.6)`
                } else {
                  styleContext.fillStyle = `rgba(180, 204, 232, 0.6)`
                }
                styleContext.strokeStyle = `rgba(14, 72, 131, 1)`
              } else if (isFir) {
                styleContext.strokeStyle = `rgba(0, 0, 0, 1)`
              } else if (isSiv) {
                styleContext.strokeStyle = `rgba(0, 92, 32, 1)`
                styleContext.setLineDash([4 * zRatio, 10 * zRatio]);
              } else if (isOverflight) {
                styleContext.strokeStyle = `rgba(255, 0, 0, 1)`
              } else if (isRmz) {
                styleContext.strokeStyle = `rgba(0, 0, 0, 1)`
                styleContext.setLineDash([OPEN_AIP_DASH_HIGHLIGHT[0] * zRatio, 10 * zRatio, 10 * zRatio, 10 * zRatio]);
              } else if (isMatz) {
                styleContext.strokeStyle = `rgba(14, 72, 131, 1)`
                styleContext.setLineDash([OPEN_AIP_DASH_HIGHLIGHT_BASE[0] * zRatio, OPEN_AIP_DASH_HIGHLIGHT_BASE[1] * zRatio]);
              } else {
                styleContext.fillStyle = `rgba(255, 0, 0, 0.2)`
                styleContext.strokeStyle = `rgba(255, 0, 0, 1)`
              }
            }

            const ctx = state.context;

            if (isWindTurbine) {
              const coords1 = coordsParam as Coordinate
              const ratio = zRatio * (properties['zIndex'] > OPEN_AIP_LOW_Z ? OPEN_AIP_LOW_Z_SCALE : 1);
              const width = OPEN_AIP_WIDTH * ratio;
              const height = OPEN_AIP_HEIGHT * ratio;
              ctx.drawImage(windTurbine.current!, coords1[0] - width / 2, coords1[1] - height, width, height)
            } else if (isTower) {
              const coords1 = coordsParam as Coordinate
              const ratio = zRatio * (properties['zIndex'] > OPEN_AIP_LOW_Z ? OPEN_AIP_LOW_Z_SCALE : 1);
              const width = OPEN_AIP_WIDTH * ratio;
              const height = OPEN_AIP_HEIGHT_LOW * ratio;
              ctx.drawImage(tower.current!, coords1[0] - width / 2, coords1[1] - height, width, height)
            } else {
              const tileExtent = (() => {
                const extent = properties["tileExtent"];
                const [topLeftX, topLeftY] = map.getPixelFromCoordinate([extent[0], extent[EXTENT_BOTTOM_INDEX]]);
                const [bottomRightX, bottomRightY] = map.getPixelFromCoordinate([extent[2], extent[1]]);
                return [topLeftX, topLeftY, bottomRightX, bottomRightY];
              })();

              ctx.save()
              {
                if ((isControlledAirspace || isRegulatedAirspace) && properties['layer'] === 'airspaces' && properties['zIndex'] > OPEN_AIP_MIN_ZOOM_BORDER) {
                  ctx.save()
                  const coordsResult = (() => {
                    const coords1 = (coordsParam as Coordinate[][]);
                    for (const element of coords1) {
                      const coords = element;

                      for (let index = 0; index < coords.length - 1; ++index) {
                        const center = [(coords[index][0] + coords[index + 1][0]) / 2, (coords[index][1] + coords[index + 1][1]) / 2]
                        if (inExtend(center, tileExtent)) {
                          let angle = Math.atan2(coords[index][1] - coords[index + 1][1], coords[index][0] - coords[index + 1][0])
                          let way = 1;

                          if ((angle > Math.PI / 2) || (angle < -Math.PI / 2)) {
                            angle = angle + Math.PI;
                            way = -1;
                          }

                          return [center, angle, way]
                        }
                      }
                    }

                    return undefined;
                  })()

                  if (coordsResult) {
                    const coords = coordsResult[0] as number[];
                    const way = coordsResult[2] as number;
                    const texts = properties['texts'];
                    const key = `${Math.floor(coords[0] / 100)} ${Math.floor(coords[1] / 100)} ${way.toString()}`;

                    const [owner, text] = (() => {
                      const existingText = texts.get(key);
                      if (existingText) {
                        return [existingText.source_id === properties['source_id'], existingText.text as string[][]]
                      } else {
                        const createdText = {
                          source_id: properties['source_id'],
                          text: [] as string[][]
                        }

                        texts.set(key, createdText);
                        return [true, createdText.text]
                      }
                    })()

                    const firstText = properties['name'] + (isCtrTma ? ' / ' + properties['icao_class'].toUpperCase() : '');
                    if (!text.some(value => value[0] === firstText)) {
                      text.push([firstText, (() => {
                        const lowerText = (() => {
                          if (properties['lower_limit_reference_datum'] === 'GND') {
                            return "GND";
                          } else if (properties['lower_limit_unit'] === 'FL') {
                            return `FL${properties['lower_limit_value']}`;
                          } else {
                            return properties['lower_limit_value'];
                          }
                        })()

                        const upperText = (() => {
                          if (properties['upper_limit_unit'] === 'FL') {
                            return `FL${properties['upper_limit_value']}`;
                          } else {
                            return properties['upper_limit_value'];
                          }
                        })()

                        return `${lowerText} / ${upperText}`
                      })()])
                    }

                    if (owner) {
                      const angle = coordsResult[1] as number
                      const labelWay = coordsResult[2] as number

                      ctx.lineWidth = Math.floor(textSettings.borderSize);
                      ctx.font = `900 ${textSettings.minSize * zRatio}px Inter-bold, sans-serif`;

                      ctx.textAlign = "center";
                      ctx.translate(coords[0], coords[1]);

                      const trans = OPEN_AIP_LABEL_OFFSET * zRatio * labelWay;

                      ctx.rotate(angle)
                      ctx.translate(0, trans);

                      for (const currentText of text) {

                        ctx.fillStyle = `rgba(${textSettings.color.red.toFixed(0)}, ${textSettings.color.green.toFixed(0)}, ${textSettings.color.blue.toFixed(0)}, ${textSettings.color.alpha})`;

                        ctx.fillText(currentText[trans > 0 ? 0 : 1], 0, 0);
                        ctx.translate(0, trans);
                        ctx.fillText(currentText[trans > 0 ? 1 : 0], 0, 0);
                        ctx.translate(0, trans);
                      }
                    }
                  }
                  ctx.restore()
                }

                ctx.beginPath()
                ctx.moveTo(tileExtent[0], tileExtent[1])
                ctx.lineTo(tileExtent[2], tileExtent[1])
                ctx.lineTo(tileExtent[2], tileExtent[EXTENT_BOTTOM_INDEX])
                ctx.lineTo(tileExtent[0], tileExtent[EXTENT_BOTTOM_INDEX])
                ctx.clip()

                setStyle(ctx);

                if (isBorder) {
                  ctx.beginPath();
                  for (const coords of (coordsParam as Coordinate[][])) {
                    ctx.moveTo(coords[0][0], coords[0][1]);
                    for (let index = 1; index < coords.length; ++index) {
                      const coord = coords[index];
                      ctx.lineTo(coord[0], coord[1]);
                    }
                  }
                  ctx.clip('evenodd');

                  if ((properties['zIndex'] > 8) && (isProhibited || isDanger || isRestricted || isCtrTma)) {
                      const tileWidth = (tileExtent[2] - tileExtent[0]);
                      const tileHeight = (tileExtent[EXTENT_BOTTOM_INDEX] - tileExtent[1]);

                      const borderCanvas = (() => {
                        const canvas = document.createElement('canvas');
                        canvas.width = tileWidth
                        canvas.height = tileHeight

                        const borderContext = canvas.getContext('2d')!;
                        setStyle(borderContext);

                        if (isDanger || isCtrTma) {
                          borderContext.fillRect(0, 0, tileWidth, tileHeight);
                        }

                        if (isProhibited || isRestricted || isDanger) {
                          const length = Norm([tileWidth, tileHeight])

                          const size = isProhibited ? 4 : 2;
                          let numStep = Math.floor(length / (2 * size));
                          if (1 === (numStep & 1)) {
                            numStep -= 1;
                          }

                          borderContext.lineWidth = 2
                          borderContext.strokeStyle = `rgba(255, 0, 0, 1)`

                          const delta = 1 / numStep;
                          for (let pos = 0; pos < 1; pos += delta) {
                            borderContext.beginPath()
                            borderContext.moveTo(tileWidth * 2 * pos, 0);
                            borderContext.lineTo(0, tileHeight * 2 * pos);
                            borderContext.stroke()

                            if (isProhibited) {
                              borderContext.beginPath()
                              borderContext.moveTo(tileWidth * (1 - 2 * pos), 0);
                              borderContext.lineTo(tileWidth, tileHeight * 2 * pos);
                              borderContext.stroke()
                            }
                          }
                        }

                        return canvas;
                      })()

                      ctx.drawImage(borderCanvas, tileExtent[0], tileExtent[1]);
                  }
                } else if (properties['layer'] === 'airspaces') {
                  if (isProhibited) {
                    for (const coords of (coordsParam as Coordinate[][])) {
                      ctx.beginPath();
                      ctx.moveTo(coords[0][0], coords[0][1]);
                      for (let index = 1; index < coords.length; ++index) {
                        const coord = coords[index];
                        ctx.lineTo(coord[0], coord[1]);
                      }

                      ctx.fill()
                    }
                  }

                  ///v4/mapbox.mapbox-terrain-v2,mapbox.mapbox-streets-v8/13/4086/2854.vector.pbf
                  let baseLineWidth = OPEN_AIP_LINE_WIDTH_MIN;
            if (isCtr || isRmz || isOverflight) {
              baseLineWidth = OPEN_AIP_LINE_WIDTH;
            } else if (isMatz) {
              baseLineWidth = OPEN_AIP_LINE_WIDTH_MATZ;
            }
            ctx.lineWidth = Math.min(OPEN_AIP_LINE_WIDTH_MAX, baseLineWidth * zRatio)
                  for (const coords of (coordsParam as Coordinate[][])) {
                    ctx.beginPath();
                    ctx.moveTo(coords[0][0], coords[0][1]);
                    for (let index = 1; index < coords.length; ++index) {
                      const coord = coords[index];
                      ctx.lineTo(coord[0], coord[1]);
                    }

                    ctx.stroke()
                  }
                }
              }
              ctx.restore()
            }
          }
        })
      }
      return undefined;
    },

    source: new VectorTileSource({
      format: new MVT(),
      tileGrid: createXYZ({
        maxZoom: 19
      }),
      url,
      tileLoadFunction: (tileParam, urlParam) => {
        const tile = (tileParam as VectorTile<Feature>);
        tile.setLoader(async (extent, _, projection) => {
          const response = await fetch(urlParam, {
            headers: [
              ["x-openaip-api-key", "bf2df3ae9c5c969fe269d1418df194f2"]
            ]
          });
          const data = await response.arrayBuffer();
          const format = tile.getFormat();

          const texts = new Map<string, {
            source_id: string
            text: string[][]
          }>();
          const features = format.readFeatures(data, {
            featureProjection: projection,
            extent
          }).filter(feature => {
            const properties = feature.getProperties();
            return ((
              properties['type'] === 'prohibited'
              || properties['type'] === 'restricted'
              || properties['type'] === 'danger'
              || properties['type'] === 'ctr'
              || properties['type'] === 'tma'
              || properties['type'] === 'fir'
              || properties['type'] === 'fis_sector'
              || properties['type'] === 'atz'
              || properties['type'] === 'matz'
              || properties['type'] === 'overflight_restriction'
              || properties['type'] === 'rmz'
              || properties['type'] === 'wind_turbine'
              || properties['type'] === 'obstacle'
              || properties['type'] === 'tower'
              || properties['type'] === 'chimney'
              || properties['type'] === 'building'
            )
              && (['airspaces', 'airspaces_border_offset_2x']
                .find(layer => (layer === properties['layer'])
                  && (tile.getTileCoord()[0] > OPEN_AIP_TILE_ZOOM_MIN))
                || ((properties['layer'] === 'obstacles') && (tile.getTileCoord()[0] > OPEN_AIP_OBSTACLE_TILE_ZOOM_MIN))))
          }).map(feature => {
            const properties = feature.getProperties();

            if (properties['layer'] === 'obstacles') {
              type Flat = {
                flatCoordinates_: number[]
              };
              const coords = (feature as unknown as Flat).flatCoordinates_ as Coordinate;

              const newFeature = new Feature();
              newFeature.setProperties({
                ...properties,
                geometry: new Point(coords),
                tileExtent: tile.extent,
                zIndex: tile.getTileCoord()[0],
                xTile: tile.getTileCoord()[1],
                yTile: tile.getTileCoord()[2],
              });

              return newFeature;
            } else {
              type Flat = {
                flatCoordinates_: number[],
                ends_: number[]
              };
              const flat = (feature as unknown as Flat);
              const coords = flat.flatCoordinates_.reduce((result, value, index) => {
                if (index === 0 || flat.ends_.includes(index)) {
                  result.push([])
                }

                const lastCoords = result.at(-1)!;
                if (index & 1) {
                  lastCoords.at(-1)![1] = value;
                } else {
                  lastCoords[lastCoords.length] = [value, 0];
                }

                return result;
              }, [] as Coordinate[][]);

              const newFeature = new Feature();
              newFeature.setProperties({
                ...properties,
                geometry: new MultiLineString(coords),
                tileExtent: tile.extent,
                zIndex: tile.getTileCoord()[0],
                xTile: tile.getTileCoord()[1],
                yTile: tile.getTileCoord()[2],
                texts,
              });

              return newFeature;
            }
          });

          tile.setFeatures(features);
        })
      }
    })
  }), [map, textSettings.borderSize, textSettings.color.alpha, textSettings.color.blue, textSettings.color.green, textSettings.color.red, textSettings.minSize, url]);

  return <>
    <div className="hidden">
      <img ref={windTurbine} src={windTurbineImg} alt={t('layers.openAip.helipad')} />
      <img ref={tower} src={towerImg} alt={t('layers.openAip.helipad')} />
    </div>
    <OlLayer source={source} opacity={opacity} order={order} active={active} minZoom={minZoom} maxZoom={maxZoom} clipAera={clipAera} />
  </>;
};