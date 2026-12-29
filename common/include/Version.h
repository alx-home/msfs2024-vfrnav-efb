/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2024 Alexandre GARCIN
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

// These macros are consumed by the Windows resource compiler (rc.exe) and must remain macros.
// NOLINTBEGIN(cppcoreguidelines-macro-usage)
#define VER_FILEVERSION     1, 5, 0, 0
#define VER_FILEVERSION_STR "1.5.0\0"

#define VER_PRODUCTVERSION     VER_FILEVERSION
#define VER_PRODUCTVERSION_STR VER_FILEVERSION_STR

#define VER_COMPANYNAME_STR     "alx-home\0"
#define VER_FILEDESCRIPTION_STR "Server application for MSFS2024 VFRNav' EFB plugin\0"
#define VER_PRODUCTNAME_STR     "MSFS2024 VFRNav' Server\0"
#define VER_COPYRIGHT_STR       "Copyright (c) 2026 Alexandre GARCIN\0"
// NOLINTEND(cppcoreguidelines-macro-usage)
