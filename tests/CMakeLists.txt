cmake_minimum_required(VERSION 3.24)

if(CMAKE_SOURCE_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR)
  project(vfrnav_js_integration LANGUAGES CXX)
  include(CTest)
  include(FetchContent)
  FetchContent_Declare(Catch2
    GIT_REPOSITORY https://github.com/catchorg/Catch2.git
    GIT_TAG v3.5.2
    GIT_SHALLOW TRUE)
  FetchContent_MakeAvailable(Catch2)
  list(APPEND CMAKE_MODULE_PATH "${catch2_SOURCE_DIR}/extras")
endif()
include(Catch)

find_program(VFRNAV_NODE_EXECUTABLE NAMES node REQUIRED)
if(EXISTS "${CMAKE_CURRENT_LIST_DIR}/../github_app/app/scripts/virustotal.adapter.mjs")
  set(VFRNAV_VT_ADAPTER "${CMAKE_CURRENT_LIST_DIR}/../github_app/app/scripts/virustotal.adapter.mjs")
else()
  set(VFRNAV_VT_ADAPTER "${CMAKE_CURRENT_LIST_DIR}/../.github/scripts/virustotal.adapter.mjs")
endif()
if(NOT EXISTS "${VFRNAV_VT_ADAPTER}")
  message(FATAL_ERROR "VirusTotal integration adapter not found: ${VFRNAV_VT_ADAPTER}")
endif()

add_executable(vfrnav_js_integration JsIntegration.cpp)
target_compile_features(vfrnav_js_integration PRIVATE cxx_std_17)
target_link_libraries(vfrnav_js_integration PRIVATE Catch2::Catch2WithMain)
target_compile_definitions(vfrnav_js_integration PRIVATE
  CATCH_CONFIG_NO_EXPERIMENTAL_STATIC_ANALYSIS_SUPPORT
  VFRNAV_NODE_EXECUTABLE="${VFRNAV_NODE_EXECUTABLE}"
  VFRNAV_VT_ADAPTER="${VFRNAV_VT_ADAPTER}"
  VFRNAV_JS_SCRATCH="${CMAKE_CURRENT_BINARY_DIR}")
if(CMAKE_SOURCE_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR)
  option(VFRNAV_JS_FULL "Enable integration tests requiring the full source tree" OFF)
else()
  set(VFRNAV_JS_FULL ON)
endif()
if(VFRNAV_JS_FULL)
  if(CMAKE_SOURCE_DIR STREQUAL CMAKE_CURRENT_SOURCE_DIR)
    set(VFRNAV_PANEL_BUILD_ROOT "${CMAKE_CURRENT_LIST_DIR}/../build")
  else()
    set(VFRNAV_PANEL_BUILD_ROOT "${CMAKE_BINARY_DIR}")
  endif()
  target_compile_definitions(vfrnav_js_integration PRIVATE
    VFRNAV_PANEL_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/adapters/panel.mjs"
    VFRNAV_PANEL_JS="${VFRNAV_PANEL_BUILD_ROOT}/efb_tablet_panel/html_ui/InGamePanels/EfbTablet/Panel.js"
    VFRNAV_AIRCRAFT_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/adapters/aircraft.mjs"
    VFRNAV_AIRCRAFT_TS="${CMAKE_CURRENT_LIST_DIR}/../server/ts/app/App/EfbAircraft/types.ts"
    VFRNAV_TOUCH_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/adapters/touch.mjs"
    VFRNAV_TOUCH_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/Utils/PanZoomGesture.ts"
    VFRNAV_POINTER_TS="${CMAKE_CURRENT_LIST_DIR}/../submodules/ts-utils/src/Events/PointerGesture.ts"
    VFRNAV_UI_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/adapters/ui.mjs"
    VFRNAV_DONATION_TS="${CMAKE_CURRENT_LIST_DIR}/../server/ts/app/App/Donation.tsx"
    VFRNAV_MAP_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/Ol/layers/OlRoute.tsx"
    VFRNAV_APP_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/app/App.tsx"
    VFRNAV_BUTTON_TS="${CMAKE_CURRENT_LIST_DIR}/../submodules/ts-utils/src/Utils/Button.tsx"
    VFRNAV_NAV_MENU_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/pages/Map/MapMenu/Menus/Nav.tsx"
    VFRNAV_MAP_MENU_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/pages/Map/MapMenu/MapMenu.tsx"
    VFRNAV_GRAPH_POINT_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/pages/NavLog/Settings/Graph/Point.tsx"
    VFRNAV_GRAPH_CONTENT_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/pages/NavLog/Settings/Graph/Content.tsx"
    VFRNAV_SETTINGS_SCROLL_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/pages/Settings/scrollToSection.tsx"
    VFRNAV_INPUT_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/adapters/input.mjs"
    VFRNAV_INPUT_BRIDGE_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/EFB/src/InputFieldBridge.ts"
    VFRNAV_KEY_EVENTS_TS="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/app/src/Utils/KeyEvents.ts"
    VFRNAV_HELP_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/../github_app/app/scripts/help.adapter.mjs"
    VFRNAV_JOYSTICK_ADAPTER="${CMAKE_CURRENT_LIST_DIR}/../vfrnav_efb/comm_wasm/Joystick.adapter.mjs"
    VFRNAV_JOYSTICK_WASM="${VFRNAV_PANEL_BUILD_ROOT}/vfrnav_efb/wasm/vfrnav_comm_wasm.wasm")
  if(TARGET efb_tablet_panel)
    add_dependencies(vfrnav_js_integration efb_tablet_panel)
  endif()
  if(TARGET vfrnav_comm_wasm)
    add_dependencies(vfrnav_js_integration vfrnav_comm_wasm)
  endif()
endif()
set(VFRNAV_JS_TEST_SPEC "" CACHE STRING "Catch2 filter for integration test discovery")
catch_discover_tests(vfrnav_js_integration
  TEST_SPEC ${VFRNAV_JS_TEST_SPEC}
  TEST_PREFIX "vfrnav_js_integration::"
  PROPERTIES TIMEOUT 60)
