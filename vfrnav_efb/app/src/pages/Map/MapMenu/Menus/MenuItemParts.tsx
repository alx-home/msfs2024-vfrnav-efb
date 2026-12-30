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

import { MouseEventHandler } from 'react';

export const MenuItemLabel = ({ name, shortName, editMode, reduced }: {
  name: string,
  shortName: string,
  editMode: boolean,
  reduced: boolean
}) => {
  return <div
    className='flex flex-row pt-1 grow'
    style={editMode ? { display: 'none' } : {}}>
    {!reduced && <div className="text-nowrap overflow-hidden h-[20px] flex group-hocus:hidden">{name}</div>}
    <div className={"text-nowrap overflow-hidden h-[20px] " + (reduced ? 'flex' : "hidden group-hocus:flex")}>{shortName}</div>
  </div>;
};

export const MenuItemEditButton = ({ onClick, image, alt, background, imageClassName }: {
  onClick: MouseEventHandler<HTMLButtonElement>,
  image: string,
  alt: string,
  background: string,
  imageClassName: string
}) => {
  return <button className={`flex w-8 h-8 hover:brightness-125 focus:border-2 focus:border-with  ${background}`}
    onClick={onClick}>
    <img className={imageClassName} src={image} alt={alt} />
  </button>;
};
