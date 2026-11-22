add_subdirectory(ts)
add_subdirectory(Tablet)

set(COMPILE_OPTIONS
    "-DWIN32_LEAN_AND_MEAN"
)

if(WATCH_MODE)
    list(APPEND COMPILE_OPTIONS
        "-DWATCH_MODE"
    )
endif()

set(SOURCES
    main.cpp
    main.rc

    Main/Main.cpp

    Base64Utils.cpp

    Window/template/Window.cpp

    Server/Server.cpp

    Server/WebSockets/EFBWebSocket.cpp
    Server/WebSockets/WebSocket.cpp
    Server/WebSockets/Messages/Messages.cpp

    SimConnect/FacilityData/AirportFacility.cpp
    SimConnect/FacilityData/Waypoint.cpp
    SimConnect/SimConnect.cpp
    SimConnect/SimConnectInterface.cpp
    SimConnect/Utils/StaticCast.cpp

    Window/template/Bindings/Files.cpp
    Window/template/Bindings/log.cpp
)

win32_executable(TARGET_NAME server
    FILES
        ${SOURCES}

    COMPILE_OPTIONS
        "${COMPILE_OPTIONS}"
)

add_subdirectory(Tablet/CompiledRig)
target_sources(server PRIVATE "${TABLET_RIG_RC}")
add_dependencies(server tablet_compiled_rig)

target_link_libraries(server
    PRIVATE
        alx-home::webview
        alx-home::json
        alx-home::jsprocpp
        vfrnav::common
        vfrnav::window
        msfs_sdk
        Dwmapi
        Bcrypt
        Boost::json
        Boost::asio
        Boost::uuid
        boost_beast
        boost_url
        tablet_fleet
        tablet_rig
        tablet_vfs
)

if(NOT WATCH_MODE)
    target_link_libraries(server
        PRIVATE
            server_resources
    )
endif()

set(MAJOR_VERSION 1)
set(MINOR_VERSION 0)
set(REVISION 0)

set(VERSION ${MAJOR_VERSION}.${MINOR_VERSION}.${REVISION})

set_target_properties(server PROPERTIES VERSION ${MAJOR_VERSION})
set_target_properties(server PROPERTIES SOVERSION ${MAJOR_VERSION}.${MINOR_VERSION})
set_target_properties(server PROPERTIES OUTPUT_NAME "msfs2024-vfrnav_server")

# PACKAGER
if(NOT WATCH_MODE)
    package(TARGET_NAME server_resources
        APP_RESOURCES
            EFB_RESOURCES vfrnav_efb
            MAIN_WINDOW_RESOURCES server_app
            TASKBAR_WINDOW_RESOURCES server_taskbar
            TASKBAR_TOOLTIP_WINDOW_RESOURCES server_taskbar_tooltip
    )
endif()