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

function SectionHeading({
  title,
  description,
  id
}: {
  readonly title: string;
  readonly description: string;
  readonly id?: string;
}) {
  return (
    <div className="mb-[1.7rem] max-w-[760px] scroll-mt-24 max-[900px]:scroll-mt-4" id={id}>
      <h2 className="mb-[.65rem] text-[clamp(1.8rem,4vw,2.65rem)] leading-[1.15] font-bold tracking-[-.035em]">{title}</h2>
      <p className="text-muted">{description}</p>
    </div>
  );
}

export default SectionHeading;
