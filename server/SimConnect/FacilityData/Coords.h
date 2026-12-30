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

#pragma once

#include <Windows.h>
#include <SimConnect.h>
#include <cmath>
#include <type_traits>
#include <utility>
#include <array>

/** @brief Coords class.
 *
 * All operations use compile-time or checked component access, so they do not throw for
 * valid template arguments. */
template <std::size_t N = 2>
class Coords : public std::array<double, N> {
public:
   using std::array<double, N>::array;  // NOLINT(modernize-use-equals-default)

   /** @brief Construct from arithmetic components.
    *
    * @param args Components; at most N values are silently zero-padded by aggregate init. */
   template <class... ARGS>
      requires((sizeof...(ARGS) <= N) && (std::is_arithmetic_v<std::remove_cvref_t<ARGS>> && ...))
   Coords(ARGS... args) noexcept
      : std::array<double, N>{static_cast<double>(args)...} {}

   /** @brief Construct by widening a smaller coordinate vector and padding remaining components.
    *
    * @param other Smaller vector copied into the leading components.
    * @param padding Values used to fill the trailing components. */
   template <std::size_t N2, class... ARGS>
      requires((N2 < N) && (sizeof...(ARGS) == N - N2))
   Coords(Coords<N2> const& other, ARGS... padding) noexcept {
      std::copy(other.begin(), other.end(), this->begin());
      std::fill(this->begin() + N2, this->end(), padding...);
   }

   /** @brief Component-wise subtraction.
    *
    * @param other Vector to subtract.
    * @return Difference vector. */
   Coords operator-(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(std::get<I>(*this) - std::get<I>(other))...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Component-wise addition.
    *
    * @param other Vector to add.
    * @return Sum vector. */
   Coords operator+(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(std::get<I>(*this) + std::get<I>(other))...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Scale every component by a scalar.
    *
    * @param scalar Factor to apply.
    * @return Scaled vector. */
   Coords operator*(double scalar) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(std::get<I>(*this) * scalar)...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Dot product with another vector.
    *
    * @param other Vector to dot with.
    * @return Dot product. */
   double operator*(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return ((std::get<I>(*this) * std::get<I>(other)) + ...);
      }(std::make_index_sequence<N>{});
   }

   /** @brief Cross product for 3D vectors (or wedge for smaller sizes).
    *
    * @param other Right-hand vector.
    * @return Cross-product vector. */
   Coords operator^(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{
           (std::get<I>(*this) * std::get<(I + 1) % N>(other)
            - std::get<(I + 1) % N>(*this) * std::get<I>(other))...
         };
      }(std::make_index_sequence<N>{});
   }

   /** @brief Divide every component by a scalar.
    *
    * @param scalar Divisor.
    * @return Scaled vector. */
   Coords operator/(double scalar) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(std::get<I>(*this) / scalar)...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Add another vector in place.
    *
    * @param other Vector to add.
    * @return Reference to this vector. */
   Coords& operator+=(Coords const& other) noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         ((std::get<I>(*this) += std::get<I>(other)), ...);
         return *this;
      }(std::make_index_sequence<N>{});
   }

   /** @brief Subtract another vector in place.
    *
    * @param other Vector to subtract.
    * @return Reference to this vector. */
   Coords& operator-=(Coords const& other) noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         ((std::get<I>(*this) -= std::get<I>(other)), ...);
         return *this;
      }(std::make_index_sequence<N>{});
   }

   /** @brief Multiply every component by a scalar in place.
    *
    * @param scalar Factor.
    * @return Reference to this vector. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   Coords& operator*=(TYPE scalar) noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         ((std::get<I>(*this) *= scalar), ...);
         return *this;
      }(std::make_index_sequence<N>{});
   }

   /** @brief Divide every component by a scalar in place.
    *
    * @param scalar Divisor.
    * @return Reference to this vector. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   Coords& operator/=(TYPE scalar) noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         ((std::get<I>(*this) /= scalar), ...);
         return *this;
      }(std::make_index_sequence<N>{});
   }

   /** @brief Negate every component.
    *
    * @return Negated vector. */
   Coords operator-() const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(-std::get<I>(*this))...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Unary plus, returning a copy.
    *
    * @return Copy of this vector. */
   Coords operator+() const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(+std::get<I>(*this))...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Compute the Euclidean length of the vector.
    *
    * @return Vector magnitude. */
   [[nodiscard]] double Length() const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return std::sqrt(((std::get<I>(*this) * std::get<I>(*this)) + ...));
      }(std::make_index_sequence<N>{});
   }

   /** @brief Return a unit-length copy, or a zero vector when the length is zero.
    *
    * @return Normalized vector. */
   [[nodiscard]] Coords Normalized() const noexcept {
      double length = this->Length();
      if (length == 0) {
         Coords zero{};
         std::fill(zero.begin(), zero.end(), 0.0);
         return zero;
      }
      return *this / length;
   }

   /** @brief Return the 2D vector rotated by 90 degrees.
    *
    * @return Orthogonal 2D vector. */
   template <class...>
      requires(N == 2)
   [[nodiscard]] Coords Orthogonal() const noexcept {
      return Coords{-std::get<1>(*this), std::get<0>(*this)};
   }

   /** @brief Return the 2D vector rotated by the given angle in radians.
    *
    * @param angle_rad Rotation angle in radians.
    * @return Rotated 2D vector. */
   template <class...>
      requires(N == 2)
   [[nodiscard]] Coords Rotated(double angle_rad) const noexcept {
      double cos_angle = std::cos(angle_rad);
      double sin_angle = std::sin(angle_rad);
      return Coords{
        std::get<0>(*this) * cos_angle - std::get<1>(*this) * sin_angle,
        std::get<0>(*this) * sin_angle + std::get<1>(*this) * cos_angle
      };
   }

   /** @brief Return the vector multiplied component-wise by a scalar.
    *
    * @param scale Factor to apply.
    * @return Scaled vector. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   Coords Scaled(TYPE scale) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return Coords{(std::get<I>(*this) * scale)...};
      }(std::make_index_sequence<N>{});
   }

   /** @brief Clamp the vector length to a maximum.
    *
    * @param max_length Maximum allowed length.
    * @return Clamped vector. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   Coords Clamped(TYPE max_length) const noexcept {
      double length = this->Length();
      if (length > max_length) {
         return this->Scaled(max_length / length);
      }
      return *this;
   }

   /** @brief Alias of Clamped keeping the vector within a maximum length.
    *
    * @param max_length Maximum allowed length.
    * @return Limited vector. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   Coords Limited(TYPE max_length) const noexcept {
      double length = this->Length();
      if (length > max_length) {
         return this->Scaled(max_length / length);
      }
      return *this;
   }

   /** @brief Narrow to a smaller coordinate vector, copying leading components.
    *
    * @return Narrowed vector. */
   template <std::size_t N2>
      requires(N2 < N)
   explicit(false) operator Coords<N2>() const noexcept {
      Coords<N2> result{};
      std::copy(this->begin(), this->begin() + N2, result.begin());
      return result;
   }

   /** @brief Component-wise equality.
    *
    * @param other Vector to compare.
    * @return Whether all components are equal. */
   bool operator==(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return ((std::get<I>(*this) == std::get<I>(other)) && ...);
      }(std::make_index_sequence<N>{});
   }

   /** @brief Compare against a scalar (zero means the zero vector, otherwise length).
    *
    * @param value Scalar to compare with.
    * @return Whether equal. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator==(TYPE value) const noexcept {
      if (value == 0.) {
         return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
            return ((std::get<I>(*this) == 0.) && ...);
         }(std::make_index_sequence<N>{});
      }
      return Length() == value;
   }

   /** @brief Inequality with another vector.
    *
    * @param other Vector to compare.
    * @return Whether any component differs. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator!=(Coords const& other) const noexcept {
      return !(*this == other);
   }

   /** @brief Inequality with a scalar.
    *
    * @param value Scalar to compare.
    * @return Whether not equal. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator!=(TYPE value) const noexcept {
      return !(*this == value);
   }

   /** @brief Lexicographic less-than comparison.
    *
    * @param other Vector to compare.
    * @return Whether this vector is less than other. */
   bool operator<(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return ((std::get<I>(*this) < std::get<I>(other)) && ...);
      }(std::make_index_sequence<N>{});
   }

   /** @brief Compare against zero components or length.
    *
    * @param value Scalar to compare.
    * @return Whether less than. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator<(TYPE value) const noexcept {
      if (value == 0) {
         return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
            return ((std::get<I>(*this) < 0) && ...);
         }(std::make_index_sequence<N>{});
      }
      return Length() < value;
   }

   /** @brief Lexicographic greater-than comparison.
    *
    * @param other Vector to compare.
    * @return Whether this vector is greater than other. */
   bool operator>(Coords const& other) const noexcept {
      return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
         return ((std::get<I>(*this) > std::get<I>(other)) && ...);
      }(std::make_index_sequence<N>{});
   }

   /** @brief Compare against zero components or length.
    *
    * @param value Scalar to compare.
    * @return Whether greater than. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator>(TYPE value) const noexcept {
      if (value == 0) {
         return [&]<std::size_t... I>(std::index_sequence<I...>) constexpr {
            return ((std::get<I>(*this) > 0) && ...);
         }(std::make_index_sequence<N>{});
      }
      return Length() > value;
   }

   /** @brief Less-or-equal comparison with another vector.
    *
    * @param other Vector to compare.
    * @return Whether less than or equal. */
   bool operator<=(Coords const& other) const noexcept { return !(*this > other); }

   /** @brief Greater-or-equal comparison with another vector.
    *
    * @param other Vector to compare.
    * @return Whether greater than or equal. */
   bool operator>=(Coords const& other) const noexcept { return !(*this < other); }

   /** @brief Less-or-equal comparison with a scalar.
    *
    * @param value Scalar to compare.
    * @return Whether less than or equal. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator<=(TYPE value) const noexcept {
      return !(*this > value);
   }

   /** @brief Greater-or-equal comparison with a scalar.
    *
    * @param value Scalar to compare.
    * @return Whether greater than or equal. */
   template <class TYPE>
      requires(std::is_arithmetic_v<std::remove_cvref_t<TYPE>>)
   bool operator>=(TYPE value) const noexcept {
      return !(*this < value);
   }

   /** @brief Convert to bool: whether the vector differs from zero.
    *
    * @return Whether the vector is non-zero. */
   explicit operator bool() const noexcept { return (*this != 0); }

   /** @brief Scale a vector from the left.
    *
    * @param scalar Factor.
    * @param coords Vector to scale.
    * @return Scaled vector. */
   friend Coords operator*(double scalar, Coords const& coords) noexcept { return coords * scalar; }
   /** @brief Divide a scalar by a vector component-wise.
    *
    * @param scalar Scalar numerator.
    * @param coords Vector denominator.
    * @return Divided vector. */
   friend Coords operator/(double scalar, Coords const& coords) noexcept { return coords / scalar; }
};

// Deduction guide to allow Coords{a, b} to deduce Coords<2>
/** @brief Forward declaration. */
template <class... ARGS>
   requires(std::is_arithmetic_v<std::remove_cvref_t<ARGS>> && ...)
Coords(ARGS&&...) -> Coords<sizeof...(ARGS)>;

// Deduction guide to allow Coords{a, b} to deduce Coords<2>
/** @brief template <std::size_t T, class... ARGS> operation. */
template <std::size_t T, class... ARGS>
   requires(std::is_arithmetic_v<std::remove_cvref_t<ARGS>> && ...)
Coords(Coords<T> const&, ARGS&&...) -> Coords<T + sizeof...(ARGS)>;

/** @brief Type alias. */
using Lat = double;
/** @brief Type alias. */
using Lon = double;
