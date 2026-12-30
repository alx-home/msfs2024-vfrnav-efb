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

import { OlLayer, OlLayerProp } from "./OlLayer";
import { useEffect, useMemo, useState, useRef, memo } from 'react';
import { Circle, Geometry, LineString, Point, Polygon, SimpleGeometry } from "ol/geom";
import { fromLonLat } from "ol/proj";
import VectorSource from "ol/source/Vector";
import { Feature } from 'ol';

import VectorLayer from "ol/layer/Vector";

import { Interactive, useMapSubSettings } from "@pages/Map/MapSettings";
import Style from "ol/style/Style";
import Stroke from "ol/style/Stroke";
import Fill from "ol/style/Fill";
import { Coordinate } from "ol/coordinate";
import { toContext } from "ol/render";
import { decodePlaneBlob, PlaneBlobResult, PlanePosContent, PlaneRecord } from "@shared/PlanPos";
import LayerGroup from "ol/layer/Group";
import { getLength } from "ol/sphere";

import { useEvent } from "react-use-event-hook";
import Text from "ol/style/Text";
import { translate } from "@shared/i18n/I18nContext";


// Fetches every blob of a record. `generation` identifies the batch this fetch belongs to:
// when a newer batch starts, the older ones are simply ignored instead of being rejected,
// so a single record change cannot cancel the fetches of its siblings.
const fetchRecord = (record: PlaneRecord, generation: number, fetchGeneration: React.MutableRefObject<number>) =>
  new Promise<PlanePosContent[]>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(translate('layers.records.fetchTimeout')));
    }, 10000);

    Promise.all(record.blobs.map((blob): Promise<PlaneBlobResult> => window.getPlaneBlob(blob)))
      .then(blobs => {
        clearTimeout(timeout);

        if (generation !== fetchGeneration.current) {
          // Superseded by a newer batch, this result is not used anymore.
          resolve([]);
          return;
        }

        resolve(blobs.flatMap((blob: PlaneBlobResult) => decodePlaneBlob(blob.value, blob.version ?? 1)));
      })
      .catch(error => {
        clearTimeout(timeout);
        reject(error);
      });
  });

const FEET_PER_METER = 3.28084;
const METERS_PER_FOOT = 0.30480;
const PROFILE_CENTER_SPAN = 200;
const PROFILE_LINE_WIDTH = 50;
const FULL_TURN_DEGREES = 180;
const PROFILE_TEXT_PADDING_HORIZONTAL = 6;
const PROFILE_TEXT_PADDING_VERTICAL = 10;
const PROFILE_TEXT_PADDING = [PROFILE_TEXT_PADDING_HORIZONTAL, PROFILE_TEXT_PADDING_VERTICAL, PROFILE_TEXT_PADDING_HORIZONTAL, PROFILE_TEXT_PADDING_VERTICAL];
const PROFILE_STROKE_WIDTH = 2;
const PROFILE_SPEED_FACTOR = 60;
const PROFILE_COORD_GROUND_INDEX = 3;
const PROFILE_COORD_VSPEED_INDEX = 4;
const PROFILE_COORD_WIND_INDEX = 5;
const PROFILE_COORD_WIND_DIRECTION_INDEX = 6;
const PROFILE_COORD_IAS_INDEX = 7;
const PROFILE_COORD_TAS_INDEX = 8;
const PROFILE_COORD_GS_INDEX = 9;
const PROFILE_COORD_HEADING_INDEX = 10;
const DEGREES_TO_RADIANS_DIVISOR = FULL_TURN_DEGREES / Math.PI;

type ProfilePoint = number[];

type ProfileOptions = {
  center: Coordinate | undefined,
  profileScale: number,
  profileRange: { min: number, max: number },
  withGround: boolean,
  profileOffset: number,
  zoom: number,
  profileSlopeOffset1: number,
  profileSlope1: number,
  profileRule1: number,
  profileSlopeOffset2: number,
  profileSlope2: number,
  profileRule2: number
};

const getProfileVec = (center: Coordinate, zoom: number, coord: ProfilePoint, height: number): Coordinate => {
  const vec: Coordinate = [coord[0] - center[0], coord[1] - center[1]];
  const factor = height / Math.max(0.0000001, zoom - height);

  vec[0] *= factor;
  vec[1] *= factor;
  return vec;
};

const addProfilePoint = (profileFeatures: Feature[], color: string, pointCoord: [number, number]) => {
  const point = new Feature({
    geometry: new Circle([pointCoord[0], pointCoord[1]], PROFILE_LINE_WIDTH)
  });
  point.setStyle(new Style({
    fill: new Fill({
      color: `rgba(${color}, 0.8)`,
    }), stroke: new Stroke({
      color: 'rgba(255, 255, 255, 0.8)',
      width: 1.5,
    })
  }));
  profileFeatures.push(point);
};

const addProfileText = (
  profileFeatures: Feature[], color: string, coord: ProfilePoint, vec2: Coordinate,
  res: number, profileOffset: number, withGround: boolean
) => {
  const textFeature = new Feature({
    geometry: new Point([coord[0] + vec2[0], coord[1] + vec2[1]])
  });

  const groundAlt = coord[PROFILE_COORD_GROUND_INDEX] * FEET_PER_METER / res + profileOffset;
  const alt = coord[2] * FEET_PER_METER / res + profileOffset + (withGround ? 0 : groundAlt);
  textFeature.setStyle(
    new Style({
      text: new Text({
        text: translate('layers.records.profileTooltip', {
          amsl: alt.toFixed(0),
          agl: (alt - groundAlt).toFixed(0),
          hdg: coord[PROFILE_COORD_HEADING_INDEX].toFixed(0),
          wind: coord[PROFILE_COORD_WIND_INDEX].toFixed(0),
          windDir: coord[PROFILE_COORD_WIND_DIRECTION_INDEX].toFixed(0),
          vspeed: (coord[PROFILE_COORD_VSPEED_INDEX] * PROFILE_SPEED_FACTOR).toFixed(0),
        })
          + (coord[PROFILE_COORD_IAS_INDEX] !== -1 ? translate('layers.records.profileIas', { ias: coord[PROFILE_COORD_IAS_INDEX].toFixed(0) }) : '')
          + (coord[PROFILE_COORD_TAS_INDEX] !== -1 ? translate('layers.records.profileTas', { tas: coord[PROFILE_COORD_TAS_INDEX].toFixed(0) }) : '')
          + (coord[PROFILE_COORD_GS_INDEX] !== -1 ? translate('layers.records.profileGs', { gs: coord[PROFILE_COORD_GS_INDEX].toFixed(0) }) : ''),
        font: '16px Calibri,sans-serif',
        fill: new Fill({ color: '#FFF' }),
        padding: PROFILE_TEXT_PADDING,
        backgroundFill: new Fill({ color: `rgba(${color}, 0.5)` }),
        backgroundStroke: new Stroke({ color: `rgba(${color}, 0.8)`, width: PROFILE_STROKE_WIDTH }),
        textAlign: 'left',
        textBaseline: 'bottom',

        offsetY: -17,
        offsetX: 22
      })
    })
  );
  profileFeatures.push(textFeature);
};

type ProfileRuleOptions = {
  profileFeatures: Feature[],
  color: string,
  profileSlopeOffset: number,
  profileSlope: number,
  profileRule: number,
  coords: ProfilePoint[],
  res: number,
  center: Coordinate,
  zoom: number,
  profileOffset: number,
  withGround: boolean
};

const getDistance = (left: Coordinate, right: Coordinate): number =>
  Math.sqrt(Math.pow(left[0] - right[0], 2) + Math.pow(left[1] - right[1], 2));

const getCoordsLength = (coords: ProfilePoint[]): number =>
  coords.reduce((total, pointCoord, index) =>
    total + (index === 0 ? 0 : getDistance(coords[index - 1], pointCoord)), 0);

const drawProfileRule = (options: ProfileRuleOptions) => {
  const {
    profileFeatures, color, profileSlopeOffset, profileSlope, profileRule,
    coords, res, center, zoom, profileOffset, withGround
  } = options;
  const segment: Coordinate[] = [];
  let dist = -getCoordsLength(coords) * profileSlopeOffset / 100;
  let lastDist = dist;
  let lastCoord: Coordinate | null = null;
  const slope = Math.atan(profileSlope * Math.PI / DEGREES_TO_RADIANS_DIVISOR);

  for (const element of coords) {
    if (lastCoord) {
      dist += getDistance(element, lastCoord);
    }

    lastCoord = element;

    const coord = element as Coordinate;
    const vec = getProfileVec(center, zoom, coord, res * Math.max(0, profileRule + profileOffset + slope * dist - profileOffset));
    const vec2 = getProfileVec(center, zoom, coord, coord[2]);
    segment.push([coord[0] + vec[0], coord[1] + vec[1]]);

    if ((lastDist < 0) && (dist >= 0)) {
      addProfilePoint(profileFeatures, color, [coord[0] + vec[0], coord[1] + vec[1]]);
      addProfilePoint(profileFeatures, color, [coord[0], coord[1]]);
      addProfilePoint(profileFeatures, color, [coord[0] + vec2[0], coord[1] + vec2[1]]);
      addProfileText(profileFeatures, color, coord, vec2, res, profileOffset, withGround);
    }

    lastDist = dist;
  }

  const boundsFeature = new Feature(new LineString(segment));
  boundsFeature.setStyle(new Style({
    fill: new Fill(), stroke: new Stroke({
      color: `rgba(${color}, 1)`,
      width: 2,
    })
  }));
  profileFeatures.push(boundsFeature);
};

const toProfilePoint = (
  elem: PlanePosContent,
  withGround: boolean,
  profileOffset: number,
  res: number
): ProfilePoint => [
    ...fromLonLat([elem.lon, elem.lat]),
    Math.max(0, ((withGround ? elem.altitude : elem.altitude - elem.ground) - profileOffset) * res) / FEET_PER_METER,
    Math.max(0, (elem.ground - profileOffset) * res) / FEET_PER_METER,
    elem.verticalSpeed,
    elem.windVelocity,
    elem.windDirection,
    elem.indicatedAirSpeed ?? -1,
    elem.trueAirSpeed ?? -1,
    elem.groundVelocity ?? -1,
    elem.heading,
  ];

const closePolygon = (profileFeatures: Feature[], segment: Coordinate[], polygonStyle: Style) => {
  const feature = new Feature(new Polygon([segment]));
  feature.setStyle(polygonStyle);
  profileFeatures.push(feature);
};

const buildProfilePolygon = (
  profileFeatures: Feature[],
  coords: ProfilePoint[],
  center: Coordinate,
  zoom: number,
  j: number,
  polygonStyle: Style
) => {
  let vecA: Coordinate = getProfileVec(center, zoom, coords[0] as Coordinate, coords[0][j + 2]);
  let begIndex = 0;
  let segment: Coordinate[] = [];
  let sign = 0;

  for (let i = 0; i < coords.length; ++i) {
    const coord = coords[i] as Coordinate;
    const vecB = getProfileVec(center, zoom, coord, coord[j + 2]);
    const signB = vecB[0] * vecA[1] - vecB[1] * vecA[0];

    if (signB * sign < 0) {
      // Curvature change => Close Polygon
      console.assert(i > 0);
      console.assert(segment.length !== 0);
      const last = segment.at(-1)!;
      for (let k = i; k >= begIndex; --k) {
        segment.push([coords[k][0], coords[k][1]]);
      }
      segment.push(segment[0].toSpliced(2));
      closePolygon(profileFeatures, segment, polygonStyle);
      segment = [last.toSpliced(2)];
      begIndex = i - 1;
      sign = 0;
    } else {
      sign = signB;
    }

    segment.push([coord[0] + vecB[0], coord[1] + vecB[1]]);
    vecA = vecB;
  }

  if (segment.length) {
    // Close last Polygon
    const i = coords.length - 1;
    console.assert(i > 0);
    for (let k = i; k >= begIndex; --k) {
      segment.push([coords[k][0], coords[k][1]]);
    }
    segment.push(segment[0].toSpliced(2));
    closePolygon(profileFeatures, segment, polygonStyle);
  }
};

const drawProfileBounds = (
  profileFeatures: Feature[],
  coords: ProfilePoint[],
  center: Coordinate,
  zoom: number,
  j: number
) => {
  const segment: Coordinate[] = [];
  for (const element of coords) {
    const coord = element as Coordinate;
    const vec = getProfileVec(center, zoom, coord, coord[j + 2]);
    segment.push([coord[0] + vec[0], coord[1] + vec[1]]);
  }

  const profileLineFeature = new Feature(new LineString(segment));
  profileLineFeature.setStyle(new Style({
    fill: new Fill(), stroke: new Stroke({
      color: `rgba(255, 255, 255, ${j === 0 ? '1' : '0.4'})`,
      width: 1,
    })
  }));
  profileFeatures.push(profileLineFeature);
};

const buildProfileLayers = (
  profileFeatures: Feature[],
  coords: ProfilePoint[],
  center: Coordinate,
  zoom: number,
  withGround: boolean,
  polygonStyle: Style
) => {
  for (let j = 0; j < (withGround ? 2 : 1); ++j) {
    buildProfilePolygon(profileFeatures, coords, center, zoom, j, polygonStyle);
    drawProfileBounds(profileFeatures, coords, center, zoom, j);
  }
};

const buildProfile = (record: PlanePosContent[], options: ProfileOptions): Feature[] => {
  const {
    center, profileScale, profileRange, withGround, profileOffset, zoom,
    profileSlopeOffset1, profileSlope1, profileRule1, profileSlopeOffset2, profileSlope2, profileRule2
  } = options;
  const res = METERS_PER_FOOT / profileScale;
  const coords: ProfilePoint[] = record
    .filter((_coord, index) =>
      (index >= profileRange.min * record.length)
      && (index < profileRange.max * record.length)
    ).map(elem => toProfilePoint(elem, withGround, profileOffset, res));
  const profileFeatures: Feature[] = [];
  const polygonStyle = new Style({
    fill: new Fill({
      color: 'rgba(0, 153, 255, 0.4)',
    }), stroke: new Stroke({
      color: 'transparent',
    })
  });

  if (!center || (coords.length === 0)) {
    return profileFeatures;
  }

  buildProfileLayers(profileFeatures, coords, center, zoom, withGround, polygonStyle);
  drawProfileRule({
    color: '255, 0, 0', profileSlopeOffset: profileSlopeOffset1, profileSlope: profileSlope1,
    profileRule: profileRule1 / FEET_PER_METER, profileFeatures, coords, res, center, zoom, profileOffset, withGround
  });
  drawProfileRule({
    color: '0, 255, 0', profileSlopeOffset: profileSlopeOffset2, profileSlope: profileSlope2,
    profileRule: profileRule2 / FEET_PER_METER, profileFeatures, coords, res, center, zoom, profileOffset, withGround
  });

  return profileFeatures;
};

export const RecordsLayer = memo(function RecordsLayerComponent({
  opacity,
  order,
  active,
  minZoom,
  maxZoom,
  clipAera
}: OlLayerProp & {
  opacity?: number
}) {
  const {
    map,
    profileScale, profileRange, profileSlope1, profileSlope2, profileSlopeOffset1, profileSlopeOffset2, profileOffset, profileRule1, profileRule2,
    recordsCenter, records: recordsParam, currentRecord, setCurrentRecord,
    withTouchdown, withGround,
  } = useMapSubSettings(settings => ({
    map: settings.map,
    profileScale: settings.profileScale,
    profileRange: settings.profileRange,
    profileSlope1: settings.profileSlope1,
    profileSlope2: settings.profileSlope2,
    profileSlopeOffset1: settings.profileSlopeOffset1,
    profileSlopeOffset2: settings.profileSlopeOffset2,
    profileOffset: settings.profileOffset,
    profileRule1: settings.profileRule1,
    profileRule2: settings.profileRule2,
    recordsCenter: settings.recordsCenter,
    records: settings.records,
    currentRecord: settings.currentRecord,
    setCurrentRecord: settings.setCurrentRecord,
    withTouchdown: settings.withTouchdown,
    withGround: settings.withGround
  }));
  const records = useMemo(() => recordsParam.filter(record => record.active), [recordsParam]);
  const [mapSize, setMapSize] = useState<number[] | undefined>(undefined);
  const [zoom, setZoom] = useState(1);

  const fetchGeneration = useRef(0);

  const center = useMemo(() => {
    if (mapSize) {
      return map.getCoordinateFromPixel([mapSize[0] * (0.5 + (recordsCenter.x - 0.5) * PROFILE_CENTER_SPAN), mapSize[1] * (0.5 + (recordsCenter.y - 0.5) * PROFILE_CENTER_SPAN)]);
    } else {
      return undefined;
    }
  }, [map, mapSize, recordsCenter.x, recordsCenter.y])


  const lastNavData = useRef<[number, PlanePosContent[]][]>(undefined);
  const navPath = useMemo(() => currentRecord
    .map(data => {
      const feature = new Feature(new LineString(data.map(pos => fromLonLat([pos.lon, pos.lat]))))
      feature.setStyle(new Style({
        renderer(coordsParam, state) {
          const ctx = state.context;
          const geometry = state.geometry.clone() as SimpleGeometry;
          geometry.setCoordinates(coordsParam);

          const renderContext = toContext(ctx, {
            pixelRatio: 1,
          });

          renderContext.setFillStrokeStyle(new Fill(), new Stroke({
            color: '#FFFFFF',
            width: 6,
          }));
          renderContext.drawGeometry(geometry);
          renderContext.setFillStrokeStyle(new Fill({}), new Stroke({
            color: 'rgba(0, 153, 255, 1)',
            width: 4,
          }));
          renderContext.drawGeometry(geometry);
        }
      }))
      return feature;
    }), [currentRecord]);

  const profile = useMemo(() => currentRecord.map(record => buildProfile(record, {
    center,
    profileScale,
    profileRange,
    withGround,
    profileOffset,
    zoom,
    profileSlopeOffset1,
    profileSlope1,
    profileRule1,
    profileSlopeOffset2,
    profileSlope2,
    profileRule2
  })), [currentRecord, profileScale, center, profileRange, withGround, profileOffset, zoom, profileSlopeOffset1, profileSlope1, profileRule1, profileSlopeOffset2, profileSlope2, profileRule2]);

  const projectionSource = useMemo(() => new VectorSource<Feature<Geometry>>({}), []);
  const pathSource = useMemo(() => new VectorSource<Feature<Geometry>>({}), []);
  const [touchDownSource, setTouchDownSource] = useState(new VectorSource<Feature<Geometry>>({
    features: [],
  }));

  const projectionLayer = useMemo(() => new VectorLayer(), []);

  const onDrag = useEvent(event => {
    const size = event.map.getSize();
    if (size) {
      if (size[0] !== mapSize?.[0] || size[1] !== mapSize?.[1]) {
        setMapSize([size[0], size[1]]);
        const nextZoom = getLength(new LineString([map.getCoordinateFromPixel([0, 0]), map.getCoordinateFromPixel([size[0], size[1]])])) * 4;
        setZoom(nextZoom);
      }
    } else {
      setMapSize(undefined);
    }
    return true;
  });
  const pathLayer = useMemo(() => {
    const vector = new VectorLayer() as VectorLayer & Interactive;

    vector.onDrag = onDrag;
    return vector
  }, [onDrag]);


  const touchdownLayer = useMemo(() => new VectorLayer({
    style: new Style({
      renderer(coordsParam, state) {
        const ctx = state.context;
        const geometry = state.geometry.clone() as SimpleGeometry;
        geometry.setCoordinates(coordsParam);

        const [x, y] = coordsParam as Coordinate;

        ctx.save()
        {
          ctx.beginPath();
          ctx.fillStyle = "rgba(0, 153, 255, 0.4)"
          ctx.strokeStyle = "#FFFFFF"
          ctx.lineWidth = 2
          ctx.arc(x, y, PROFILE_LINE_WIDTH, 0, 2 * Math.PI);
          ctx.fill();
          ctx.stroke();

          const speed = state.feature.get("speed") as number;
          ctx.font = "15px Inter-bold, sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#FFFFFF"

          ctx.translate(x, y);
          ctx.rotate(-map.getView().getRotation())
          ctx.fillText(speed.toFixed(0) + "ft/min", 0, 4)// @todo parameters
        }
        ctx.restore()
      }
    }),
  }), [map]);

  const group = useMemo(() => new LayerGroup({
    layers: [
      pathLayer,
      projectionLayer,
      touchdownLayer
    ]
  }), [touchdownLayer, projectionLayer, pathLayer])

  const fetching = useRef(0);
  const navDataPromise = useRef(Promise.resolve());
  const updateNavData = useEvent(() => {
    if (fetching.current !== 0) {
      // Already fetching nav data for a previous change, we can skip this update
      return;
    }

    fetching.current += 1;

    fetchGeneration.current += 1;
    const generation = fetchGeneration.current;
    const newData: Promise<PlanePosContent[]>[] = [];

    const activeRecords = records.filter(record => record.active);
    for (const record of activeRecords) {
      const oldData = lastNavData.current?.find(([id,]) => id === record.id)
      if (oldData) {
        // Record already exists, we can keep its data
        newData.push(Promise.resolve(oldData[1]));
      } else {
        // New record, we need to fetch its data
        newData.push(fetchRecord(record, generation, fetchGeneration));
      }
    }

    console.assert(newData.length === activeRecords.length);
    Promise.all(newData).then(results => {
      if (generation !== fetchGeneration.current) {
        // A newer update superseded this one, do not overwrite its data.
        return;
      }

      lastNavData.current = activeRecords.map((record, index) => [record.id, results[index]]);
      const touchdowns = activeRecords
        .map((record, index) => {
          const data = results[index];
          const pos = data.at(-1)!;
          const coords = fromLonLat([pos.lon, pos.lat])

          const feature = new Feature(new Point(coords));
          feature.set("speed", record.touchdown);
          return feature;
        });

      setCurrentRecord(results);
      setTouchDownSource(
        new VectorSource<Feature<Geometry>>({
          features: touchdowns
        })
      );
    }).catch(error => {
      console.error("Error fetching nav data", error);
    }).finally(() => {
      --fetching.current;
    });
  });

  // Update nav data when records change if :
  // - We are not already fetching nav data for a previous change
  // - The number of active records has changed
  // - Or if there is at least one active record that was not present in the previous nav data
  // - Or if there is at least one record that was present in the previous nav data but is not active anymore
  useEffect(() => {
    if ((fetching.current === 0) &&
      ((records.filter(record => record.active).length !== lastNavData.current?.length)
        || records.some(record => record.active && !lastNavData.current!.some(([id,]) => id === record.id))
        || records.some(record => !record.active && lastNavData.current!.find(([id,]) => id === record.id)))) {
      navDataPromise.current = navDataPromise.current.then(updateNavData);
    }
  }, [records, updateNavData])

  useEffect(() => {
    projectionLayer.setSource(projectionSource)
  }, [projectionLayer, projectionSource])

  useEffect(() => {
    pathLayer.setSource(pathSource)
  }, [pathLayer, pathSource])

  useEffect(() => {
    (() => {
      projectionSource.clear();
      projectionSource.addFeatures(profile.flat())
    })()
  }, [profile, projectionSource])

  useEffect(() => {
    pathSource.clear();
    pathSource.addFeatures(navPath)
  }, [navPath, pathSource])

  useEffect(() => {
    (() => {
      if (withTouchdown) {
        touchdownLayer.setSource(touchDownSource)
      } else {
        touchdownLayer.setSource(new VectorSource());
      }
    })()
  }, [touchDownSource, touchdownLayer, withTouchdown])


  return <OlLayer key={"airports"} source={group} opacity={opacity} order={order} active={active} minZoom={minZoom} maxZoom={maxZoom} clipAera={clipAera} />
});
