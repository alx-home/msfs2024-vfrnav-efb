# Watch Mode

option(WATCH_MODE "Enable watch mode in debug mode" ON)

if(NOT CMAKE_BUILD_TYPE STREQUAL "Debug")
    set(WATCH_MODE false)
endif()

# Promise
option(PROMISE_MEMCHECK_RELEASE "Enable promise leak detection in release mode" OFF)
option(PROMISE_MEMCHECK_DEBUG "Enable promise leak detection in debug mode" ON)
option(PROMISE_MEMCHECK_FULL "Dump leaked promises" ON)

# Forward to the jsprocpp subproject, which reads the JSPROCPP_* cache variables. Without this the
# library would use its own defaults and these options would silently do nothing.
set(JSPROCPP_MEMCHECK_RELEASE "${PROMISE_MEMCHECK_RELEASE}" CACHE BOOL "Enable JSProCpp leak detection in release mode" FORCE)
set(JSPROCPP_MEMCHECK_DEBUG "${PROMISE_MEMCHECK_DEBUG}" CACHE BOOL "Enable JSProCpp leak detection in debug mode" FORCE)
set(JSPROCPP_MEMCHECK_FULL "${PROMISE_MEMCHECK_FULL}" CACHE BOOL "Dump leaked JSProCpp promises" FORCE)

# Webview
if(CMAKE_SYSTEM_NAME STREQUAL "Windows")
    option(WEBVIEW_USE_BUILTIN_MSWEBVIEW2 "Use built-in MS WebView2" ON)
endif()

set(MSFS_SDK_LOCATION "C:/MSFS 2024 SDK" CACHE STRING "MSFS 2024 SDK Path")
set(VFRNAV_VERSION "1.5.1" CACHE STRING "Application version (release tag or semantic version)")