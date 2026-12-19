include(FetchContent)

if(BUILD_TESTING)
    FetchContent_Declare(
        Catch2
        GIT_REPOSITORY https://github.com/catchorg/Catch2.git
        GIT_TAG v3.5.2
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(Catch2)
    list(APPEND CMAKE_MODULE_PATH "${catch2_SOURCE_DIR}/extras")
    include(Catch)
endif()

list(APPEND CMAKE_MODULE_PATH "${CMAKE_SOURCE_DIR}/cmake/modules")

find_package(MSFS_SDK MODULE REQUIRED)

message(STATUS "Fetching alx-home::ts-utils")
FetchContent_Declare(
    ts_utils
    GIT_REPOSITORY https://github.com/alx-home/ts-utils
    GIT_TAG 14ba41999243d3308aede223c2f46a5a053042a3
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::build_tools")
FetchContent_Declare(
    build_tools
    GIT_REPOSITORY https://github.com/alx-home/build_tools
    GIT_TAG 8ea5a26601db8d93060ff7a5ecbd894c312db45e
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::cpp_utils")
FetchContent_Declare(
    cpp_utils
    GIT_REPOSITORY https://github.com/alx-home/cpp_utils
    GIT_TAG 9e2b2724c58c15408b80e43e704aad722db45c33
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::webview")
FetchContent_Declare(
    webview
    GIT_REPOSITORY https://github.com/alx-home/webview
    GIT_TAG 351921e50a6c8cced8832a1475ddd6e80649f205
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::json")
FetchContent_Declare(
    json
    GIT_REPOSITORY https://github.com/alx-home/json
    GIT_TAG ce8f24953becbbef3cac867e0871489c15ef72b1
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jsprocpp")
FetchContent_Declare(
    promise
    GIT_REPOSITORY https://github.com/alx-home/JSProCpp
    GIT_TAG a8e5a8e48266a0e9d66fdeb562d1e3bd2e38dbe0
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jspronet")
FetchContent_Declare(
    jspronet
    GIT_REPOSITORY https://github.com/alx-home/JSProNet.git
    GIT_TAG 18583631702dd5ec77d4dcf51bf88c077cabbd97
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::windows")
FetchContent_Declare(
    windows
    GIT_REPOSITORY https://github.com/alx-home/windows
    GIT_TAG f5a150a4372745f80535e2c23ca8a13ae54e255c
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching upx...")
FetchContent_Declare(
    upx
    GIT_REPOSITORY https://github.com/upx/upx.git
    GIT_TAG v5.3.0
    GIT_SHALLOW TRUE
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching zlib...")
FetchContent_Declare(
    zlib
    GIT_REPOSITORY https://github.com/madler/zlib.git
    GIT_TAG v1.3.1
    GIT_SHALLOW TRUE
    GIT_PROGRESS TRUE
)

FetchContent_MakeAvailable(zlib)

# @TODO first configure failed...
set(UPX_CONFIG_CMAKE_DISABLE_TEST ON)
# UPX prefers its persisted option cache, even on subsequent reconfigurations.
set(UPX_CACHE_VALUE_UPX_CONFIG_CMAKE_DISABLE_TEST ON)
set(JSPRONET_BUILD_TESTS ${BUILD_TESTING})
FetchContent_MakeAvailable(upx build_tools cpp_utils windows promise jspronet json webview ts_utils)

