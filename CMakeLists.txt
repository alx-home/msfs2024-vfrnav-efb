#
# SPDX-License-Identifier: (GNU General Public License v3.0 only)
# Copyright © 2024 Alexandre GARCIN
#
# This program is free software: you can redistribute it and/or modify it under the terms of the
# GNU General Public License as published by the Free Software Foundation, version 3.
#
# This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
# even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
# General Public License for more details.
#
# You should have received a copy of the GNU General Public License along with this program. If
# not, see <https://www.gnu.org/licenses/>.
#

cmake_minimum_required(VERSION 3.20)

# CMake Options
include(${CMAKE_CURRENT_SOURCE_DIR}/cmake/options.cmake)

string(REGEX MATCH "[0-9]+\\.[0-9]+\\.[0-9]+(\\.[0-9]+)?" VFRNAV_NUMERIC_VERSION "${VFRNAV_VERSION}")
if(NOT VFRNAV_NUMERIC_VERSION)
   message(FATAL_ERROR "VFRNAV_VERSION must contain a numeric MAJOR.MINOR.PATCH version (got '${VFRNAV_VERSION}')")
endif()
string(REPLACE "." ";" VFRNAV_VERSION_PARTS "${VFRNAV_NUMERIC_VERSION}")
list(LENGTH VFRNAV_VERSION_PARTS VFRNAV_VERSION_PART_COUNT)
list(GET VFRNAV_VERSION_PARTS 0 VFRNAV_VERSION_MAJOR)
list(GET VFRNAV_VERSION_PARTS 1 VFRNAV_VERSION_MINOR)
list(GET VFRNAV_VERSION_PARTS 2 VFRNAV_VERSION_PATCH)
if(VFRNAV_VERSION_PART_COUNT GREATER 3)
   list(GET VFRNAV_VERSION_PARTS 3 VFRNAV_VERSION_BUILD)
else()
   set(VFRNAV_VERSION_BUILD 0)
endif()
set(VFRNAV_FILEVERSION "${VFRNAV_VERSION_MAJOR}, ${VFRNAV_VERSION_MINOR}, ${VFRNAV_VERSION_PATCH}, ${VFRNAV_VERSION_BUILD}")
string(REGEX REPLACE "^[vV]" "" VFRNAV_VERSION_NORMALIZED "${VFRNAV_VERSION}")

project(vfrnav LANGUAGES C CXX)

include(CTest)
include(${CMAKE_CURRENT_SOURCE_DIR}/cmake/ClangChecks.cmake)

set(FETCHCONTENT_SOURCE_DIR_TS_UTILS ${CMAKE_SOURCE_DIR}/submodules/ts-utils)
set(FETCHCONTENT_SOURCE_DIR_BUILD_TOOLS ${CMAKE_SOURCE_DIR}/submodules/build_tools)
set(FETCHCONTENT_SOURCE_DIR_WEBVIEW ${CMAKE_SOURCE_DIR}/submodules/webview)
set(FETCHCONTENT_SOURCE_DIR_JSON ${CMAKE_SOURCE_DIR}/submodules/json)
set(FETCHCONTENT_SOURCE_DIR_PROMISE ${CMAKE_SOURCE_DIR}/submodules/JSProCpp)
set(FETCHCONTENT_SOURCE_DIR_JSPRONET ${CMAKE_SOURCE_DIR}/submodules/JSProNet)
set(FETCHCONTENT_SOURCE_DIR_WINDOWS ${CMAKE_SOURCE_DIR}/submodules/windows)
set(FETCHCONTENT_SOURCE_DIR_CPP_UTILS ${CMAKE_SOURCE_DIR}/submodules/cpp_utils)

add_subdirectory(${CMAKE_CURRENT_SOURCE_DIR}/submodules/build_tools)

include(${CMAKE_CURRENT_SOURCE_DIR}/cmake/dependencies.cmake)

add_subdirectory(window)

# Compile all explicit JSON instantiations once for the project, rather than duplicating them
# in every executable and test target that happens to include one of the declaring headers.
add_library(vfrnav_json_instantiations STATIC
   server/Server/WebSockets/Messages/Messages.h
   server/Tablet/Fleet.h
   server/Tablet/Fleet/Package.h
   server/Tablet/FleetError.h
   server/Tablet/Rig/RigModel.h
   installer/Community/InstallCommunity.h
   server/tests/BuildFleetRig.h
)
target_compile_features(vfrnav_json_instantiations PRIVATE cxx_std_23)
target_compile_definitions(vfrnav_json_instantiations PRIVATE NOMINMAX WIN32_LEAN_AND_MEAN)
target_link_libraries(vfrnav_json_instantiations PRIVATE
   alx-home::json
   alx-home::jsprocpp
   vfrnav::window
)
alx_home_json_instantiate(vfrnav_json_instantiations)

add_subdirectory(common)
add_subdirectory(packager)
add_subdirectory(vfrnav_efb)
add_subdirectory(efb_tablet_panel)
add_dependencies(vfrnav_efb_msfs efb_tablet_panel)
add_subdirectory(server)
add_subdirectory(installer)
add_subdirectory(github_app)

if(BUILD_TESTING)
   add_subdirectory(tests)
   add_custom_target(vfrnav_tests DEPENDS
      tablet_fleet_test tablet_rig_test tablet_compiled_rig_test
      tablet_templates_test tablet_vfs_test vfrnav_js_integration efb_connections_test
      http_session_test)
endif()

# Build-time clang-tidy and clangd enforcement for the first-party VFRNav targets only. The
# dependencies fetched by `cmake/dependencies.cmake` keep their own lint integration.
set(VFRNAV_CLANG_CHECK_TARGETS
   vfrnav_common
   vfrnav_json_instantiations
   vfrnav_window
   packager
   installer
   server
   tablet_templates
   tablet_vfs
   tablet_rig
   tablet_fleet
)
if(BUILD_TESTING)
   list(APPEND VFRNAV_CLANG_CHECK_TARGETS
      http_session_test
      efb_connections_test
      tablet_fleet_rig_sources
      tablet_compiled_rig_test
      tablet_rig_test
      tablet_fleet_test
      tablet_templates_test
      tablet_vfs_test
      vfrnav_js_integration
   )
endif()
if(TARGET vfrnav_comm_wasm_obj)
   list(APPEND VFRNAV_CLANG_CHECK_TARGETS vfrnav_comm_wasm_obj)
endif()
foreach(VFRNAV_TARGET IN LISTS VFRNAV_CLANG_CHECK_TARGETS)
   if(TARGET ${VFRNAV_TARGET})
      vfrnav_enable_clang_checks(${VFRNAV_TARGET})
   endif()
endforeach()

add_custom_target(init_submodules
   WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}
   COMMAND git submodule update --init --recursive
)

add_custom_target(init_npm
   WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}/app
   COMMENT "initializing npm modules"
   COMMAND npm install
)

add_custom_target(init
   COMMENT "initializing git submodules"
   DEPENDS init_submodules init_npm
)

# Organize targets directories
set_property(GLOBAL PROPERTY USE_FOLDERS ON)

function(get_all_targets _result _dir)
   get_property(_subdirs DIRECTORY "${_dir}" PROPERTY SUBDIRECTORIES)

   foreach(_subdir IN LISTS _subdirs)
      get_all_targets(${_result} "${_subdir}")
   endforeach()

   get_directory_property(_sub_targets DIRECTORY "${_dir}" BUILDSYSTEM_TARGETS)
   set(${_result} ${${_result}} ${_sub_targets} PARENT_SCOPE)
endfunction()

get_all_targets(ALL_TARGETS ${CMAKE_CURRENT_LIST_DIR})
get_directory_property(server_targets DIRECTORY server BUILDSYSTEM_TARGETS)
get_directory_property(jspronet_targets DIRECTORY "${jspronet_SOURCE_DIR}" BUILDSYSTEM_TARGETS)

foreach(VARIABLE ${ALL_TARGETS})
   if(VARIABLE MATCHES "^upx.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Tools/upx")
   elseif(VARIABLE MATCHES "^(Continuous|Nightly|Experimental).*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Tools/upx/CTestDashboardTargets/")
   elseif(VARIABLE MATCHES "^(vfrnav|jspronet)_clangd_")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Tools/clangd")
   elseif(VARIABLE MATCHES "^zlib.*|example|minigzip$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Packages/zlib")
   elseif(VARIABLE MATCHES "^Catch2(WithMain)?$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Packages/Catch2")
   elseif(VARIABLE MATCHES "^(llhttp|wslay)$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Packages")
   elseif(VARIABLE MATCHES "^alx-home_.*|promise_test|jsprocpp$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Packages/alx-home")
   elseif(VARIABLE MATCHES "^init.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Configure")
   elseif(VARIABLE MATCHES "^installer.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Installer")
   elseif(VARIABLE MATCHES "^packager.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Build")
   elseif(VARIABLE IN_LIST server_targets AND VARIABLE MATCHES "_test$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Server/tests")
   elseif(VARIABLE MATCHES "^server.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Server")
   elseif(VARIABLE IN_LIST jspronet_targets AND VARIABLE MATCHES "_test$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Server/tests")
   elseif(VARIABLE IN_LIST jspronet_targets)
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Packages/alx-home")
   elseif(VARIABLE MATCHES "^vfrnav_common.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/common")
   elseif(VARIABLE MATCHES "^vfrnav_window$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/common")
   elseif(VARIABLE MATCHES "^vfrnav.*_wasm.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/EFB/WASM")
   elseif(VARIABLE MATCHES "^tablet_.*_test$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Tablet/tests")
   elseif(VARIABLE MATCHES "^tablet_.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Tablet")
   elseif(VARIABLE MATCHES "^efb_tablet_.*panel.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Tablet/Panel")
   elseif(VARIABLE MATCHES "^efb_tablet_.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/Tablet")
   elseif(VARIABLE MATCHES "^github_app($|_.*)")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/GitHub App")
   elseif(VARIABLE MATCHES "^vfrnav.*$")
      set_property(TARGET ${VARIABLE} PROPERTY FOLDER "VFRNav/Core/EFB")
   endif()
endforeach()