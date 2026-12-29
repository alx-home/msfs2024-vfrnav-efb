/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "../Server/WebSockets/EFBConnections.h"
#include <catch2/catch_test_macros.hpp>
#include <json/json.inl>

namespace {
constexpr std::size_t FIRST_CONNECTION_ID{10};
constexpr std::size_t SECOND_CONNECTION_ID{20};
constexpr std::size_t UNKNOWN_CONNECTION_ID{30};
constexpr std::size_t FIRST_REQUESTER_ID{100};
constexpr std::size_t SECOND_REQUESTER_ID{200};
constexpr std::size_t NAV_DATA_ID{7};

struct Socket {
   std::vector<ws::Proxy> messages_{};
   void                   VDispatchMessage(std::size_t id, ws::Message message) {
      messages_.push_back({.id_ = id, .content_ = std::move(message)});
   }
};

ws::msg::ExportPdfs
Batch() {
   return {.pdfs_ = {{.name_ = "Chart.pdf", .id_ = "chart-id", .num_blobs_ = 2}}};
}
}  // namespace

TEST_CASE("Uploads reach every EFB while ordinary queries use one", "[efb][upload]") {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);

   ws::msg::ExportNav nav;
   nav.data_.push_back({.id_ = NAV_DATA_ID, .name_ = "LFPO - LFOX"});
   nav.deviation_preset_ = "Compass";
   connections.Send(FIRST_REQUESTER_ID, nav);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   connections.Send(
     FIRST_REQUESTER_ID, ws::msg::PdfBlob{.document_ = 0, .id_ = 0, .data_ = "JVBERi0="}
   );
   connections.Send(
     FIRST_REQUESTER_ID, ws::msg::PdfBlob{.document_ = 0, .id_ = 1, .data_ = "ZW9m"}
   );

   REQUIRE(first->messages_.size() == 4);
   REQUIRE(second->messages_.size() == 4);
   for (std::size_t i = 0; i < first->messages_.size(); ++i) {
      CHECK(js::Stringify(first->messages_.at(i)) == js::Stringify(second->messages_.at(i)));
   }
   CHECK(
     std::get<ws::msg::ExportNav>(second->messages_.at(0).content_).data_.at(0).name_
     == "LFPO - LFOX"
   );
   CHECK(
     std::get<ws::msg::ExportNav>(second->messages_.at(0).content_).deviation_preset_ == "Compass"
   );
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.at(2).content_).data_ == "JVBERi0=");
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.at(3).content_).id_ == 1);

   connections.Send(FIRST_REQUESTER_ID, ws::msg::GetFuel{});
   CHECK(first->messages_.size() == 5);
   CHECK(second->messages_.size() == 4);
   connections.Remove(FIRST_CONNECTION_ID);
   CHECK(connections.Primary() == second);
   connections.Send(FIRST_REQUESTER_ID, ws::msg::GetFuel{});
   CHECK(second->messages_.size() == 5);
   connections.Remove(SECOND_CONNECTION_ID);
   CHECK(connections.Empty());
}

TEST_CASE(
  "PDF completion waits for all recipients and rejects stale acknowledgements",
  "[efb][pdf]"
) {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const old_token = first->messages_.back().id_;
   REQUIRE(old_token > 2);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(UNKNOWN_CONNECTION_ID, old_token));
   CHECK(connections.Processed(SECOND_CONNECTION_ID, old_token) == FIRST_REQUESTER_ID);
   CHECK_FALSE(connections.Processed(SECOND_CONNECTION_ID, old_token));

   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const token = first->messages_.back().id_;
   REQUIRE(token != old_token);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(SECOND_CONNECTION_ID, old_token));
   CHECK_FALSE(connections.Processed(SECOND_CONNECTION_ID, token));
   CHECK(connections.Processed(FIRST_CONNECTION_ID, token) == FIRST_REQUESTER_ID);
}

TEST_CASE(
  "PDF batches snapshot recipients and keep simultaneous requesters separate",
  "[efb][pdf]"
) {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const first_token = first->messages_.back().id_;
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, ws::msg::PdfBlob{.data_ = "first"});
   REQUIRE(second->messages_.empty());
   connections.Send(SECOND_REQUESTER_ID, Batch());
   auto const second_token = first->messages_.back().id_;
   CHECK(first_token != second_token);
   connections.Send(SECOND_REQUESTER_ID, ws::msg::PdfBlob{.data_ = "second"});
   CHECK(second->messages_.size() == 2);
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.back().content_).data_ == "second");
   CHECK(connections.Processed(FIRST_CONNECTION_ID, first_token) == FIRST_REQUESTER_ID);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, second_token));
   CHECK(connections.Processed(SECOND_CONNECTION_ID, second_token) == SECOND_REQUESTER_ID);
}

TEST_CASE("Interrupted PDF uploads cannot report success or contaminate retries", "[efb][pdf]") {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const token = first->messages_.back().id_;
   connections.Remove(SECOND_CONNECTION_ID);
   connections.Send(FIRST_REQUESTER_ID, ws::msg::PdfBlob{.data_ = "remaining"});
   CHECK(std::get<ws::msg::PdfBlob>(first->messages_.back().content_).data_ == "remaining");
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, token));
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const retry = first->messages_.back().id_;
   CHECK(connections.Processed(FIRST_CONNECTION_ID, retry) == FIRST_REQUESTER_ID);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const abandoned = first->messages_.back().id_;
   connections.RemoveRequester(FIRST_REQUESTER_ID);
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, abandoned));
}

TEST_CASE(
  "Disconnecting an acknowledged EFB does not fail the remaining recipients",
  "[efb][pdf]"
) {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(FIRST_CONNECTION_ID, first);
   connections.Add(SECOND_CONNECTION_ID, second);
   connections.Send(FIRST_REQUESTER_ID, Batch());
   auto const token = first->messages_.back().id_;
   CHECK_FALSE(connections.Processed(FIRST_CONNECTION_ID, token));
   connections.Remove(FIRST_CONNECTION_ID);
   CHECK(connections.Processed(SECOND_CONNECTION_ID, token) == FIRST_REQUESTER_ID);
}
